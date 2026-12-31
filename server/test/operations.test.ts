/** What an administrator is told: the readiness check, the first page, and the email when something needs a person. */

import { Usage } from '../lib/usage.js';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STOP } from '../app.js';
import { sql } from '../db/index.js';
import { recordError, teller } from '../lib/problems.js';
import { checkAll } from '../ops/check.js';
import { troubles, watch } from '../ops/watch.js';
import { SpeechError } from '../voice/speech.js';
import type { AdminOverview, Finding, UsageView } from '../../shared/views.js';
import { SITE, makeInstitute, makeWorld, wait, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());

const attention = async () => ((await boss.get('/admin/overview')).body as AdminOverview).attention;

describe('ready for a class?', () => {
  const find = (all: Finding[], name: string) => all.find((f) => f.name === name);

  it('uses every service and says in words what is not right', async () => {
    w.speech.heard.push('Good morning. Why does a steel ship float?');
    const { findings } = (await boss.post('/admin/check')).body as { findings: Finding[] };
    // On a real Postgres the tests sign in as its superuser, which an app never should.
    expect(find(findings, 'Database')).toMatchObject(w.db.kind === 'pglite' ? { state: 'ok' } : { state: 'look', detail: expect.stringContaining('superuser') });
    expect(find(findings, 'Speaking')?.state).toBe('ok');
    expect(find(findings, 'Hearing')?.state).toBe('ok');
    expect(find(findings, 'AI model')).toMatchObject({ state: 'fix', detail: expect.stringContaining('AWS_REGION is not set') });
    // A laptop asks drafts too, so this does not stop anybody here.
    expect(find(findings, 'Questions')).toMatchObject({ state: 'look', detail: expect.stringMatching(/^0 of \d+ are approved\. This computer asks drafts too, but on a live site interviews cannot start until/) });
  });

  it('says how long the approved questions last', async () => {
    const live = { ...w.s, cfg: { ...w.s.cfg, production: true } };
    const questions = async () => find(await checkAll(live), 'Questions');
    await w.db.run(sql`update questions set status = 'approved'`);
    expect(await questions()).toMatchObject({ state: 'ok', detail: expect.stringMatching(/^\d+ approved\. A student hears 49 a week, so the same ones begin to come back after about [4-9] weeks\.$/) });
    // Enough to start with, but one round would be the same every day.
    await w.db.run(sql`update questions set status = 'draft' where round = 'hr' and id not in (select id from questions where round = 'hr' order by id limit 8)`);
    expect(await questions()).toMatchObject({ state: 'look', detail: expect.stringContaining('the smallest round has only 8') });
    await w.db.run(sql`update questions set status = 'draft'`);
    expect(await questions()).toMatchObject({ state: 'fix', detail: expect.stringContaining('Interviews cannot start') });
  });

  it('knows an empty voice account from a broken one', async () => {
    const usual = w.speech.say.bind(w.speech);
    // eslint-disable-next-line require-yield
    w.speech.say = async function* () {
      throw new SpeechError('Access denied.', 403);
    };
    expect(find(await checkAll(w.s), 'Speaking and hearing')).toMatchObject({ state: 'fix', detail: expect.stringMatching(/^AWS refused this server\. Check AWS_REGION/) });
    w.speech.say = usual;
    w.speech.down = true;
    expect(find(await checkAll(w.s), 'Speaking')).toMatchObject({ state: 'fix', detail: 'The voice did not answer: speech is down.' });
    w.speech.down = false;
  });

  it('knows what today has cost, also after a restart', async () => {
    const [u] = await w.db.many<{ id: string }>(sql`insert into users (email) values ('payer@example.com') returning id`);
    const payer = { userId: u!.id, instituteId: null };
    const log = { error: () => undefined } as never;
    const a = new Usage(w.db, log, 60_000, 10);
    // Ten minutes of hearing are 9.3 rupees, a thousand letters 1.5.
    a.add(payer, 'stt_seconds', 600);
    expect(a.over()).toBe(false);
    a.add(null, 'tts_chars', 1_000);
    expect([a.over(), a.over(1.25)]).toEqual([true, false]);
    await a.flush();
    const b = new Usage(w.db, log, 60_000, 10);
    expect(b.over()).toBe(false);
    await b.recall();
    // What was recorded for nobody in particular is not on record.
    expect(b.over()).toBe(false);
    b.add(payer, 'stt_seconds', 60);
    expect(b.over()).toBe(true);
    const free = new Usage(w.db, log, 60_000, 0);
    free.add(payer, 'tts_chars', 1e9);
    expect(free.over()).toBe(false);
    await w.db.run(sql`delete from users where id = ${u!.id}`);
  });

  it('asks for backups on a live site only', async () => {
    expect((await checkAll(w.s)).some((f) => f.name === 'Backups')).toBe(false);
    const live = { ...w.s, cfg: { ...w.s.cfg, production: true } };
    expect((await troubles(live)).map((t) => t.key)).toContain('backups');
    await w.db.run(sql`insert into ops_events (kind, ok, detail) values ('backup', true, '2MB')`);
    expect((await troubles(live)).map((t) => t.key)).not.toContain('backups');
    await w.db.run(sql`update ops_events set created_at = now() - interval '3 days' where kind = 'backup'`);
    expect(await troubles(live)).toContainEqual({ key: 'backups', text: 'Backups: The last good one is 72 hours old. Last message: 2MB.' });
    await w.db.run(sql`delete from ops_events`);
  });
});

describe('use and cost', () => {
  it('has a price for each kind of work, and knows whose it was', async () => {
    const { id, students } = await makeInstitute(w, boss, { name: 'Thrifty Academy' });
    const { user_id } = (await w.db.one<{ user_id: string }>(sql`select user_id from members where id = ${students[0]!.id}`))!;
    const payer = { userId: user_id, instituteId: id };
    for (const [metric, amount] of [['live_in', 1e6], ['live_out', 1e5], ['llm_in', 1e6], ['llm_out', 1e5], ['tts_chars', 10_000], ['stt_seconds', 600]] as const) w.s.usage.add(payer, metric, amount);
    const u = (await boss.get('/admin/usage')).body as UsageView;
    // At 93 rupees a dollar: 14.37 and 5.75 for the live model, and the same for marking.
    expect(u).toMatchObject({ rupees: 64.41, totals: { tokens: 2_200_000, letters: 10_000, seconds: 600 }, parts: { model: 40.23, voice: 14.88, hearing: 9.3 } });
    expect(u.institutes.find((i) => i.id === id)).toMatchObject({ name: 'Thrifty Academy', rupees: 64.41 });
  });
});

describe('a stop', () => {
  it('lets a request finish, but does not keep everyone waiting for a very slow one', async () => {
    const own = await makeWorld();
    const { students } = await makeInstitute(own, await own.admin(), { name: 'Patient Academy' });
    const p = students[0]!.person;
    const { question } = (await p.get('/practice')).body;
    const usual = { answers: STOP.answers, json: own.model.json };
    STOP.answers = 1_000;
    let asked = 0;
    own.model.json = (async (...a: Parameters<typeof usual.json>) => {
      await wait(asked++ ? 600_000 : 300);
      return usual.json.apply(own.model, a);
    }) as typeof usual.json;
    const site = await own.address();
    const send = () => fetch(`http://${site}/api/v1/practice`, {
      method: 'POST', headers: { cookie: p.cookie, origin: SITE, 'content-type': 'application/json' },
      body: JSON.stringify({ attemptId: randomUUID(), questionId: question.id, answer: 'The weight of the water it moves holds it up.' }),
    }).then((r) => r.status, () => 'cut');
    const quick = send();
    while (asked < 1) await wait(5);
    const slow = send();
    while (asked < 2) await wait(5);
    const from = Date.now();
    await own.app.close();
    expect(Date.now() - from).toBeLessThan(2_000);
    expect([await quick, await slow]).toEqual([200, 'cut']);
    STOP.answers = usual.answers;
    await own.close();
  }, 30_000);
});

describe('when something needs a person', () => {
  it('writes the same trouble down once a minute at most', async () => {
    const tell = teller(w.db, w.s.log);
    for (let i = 0; i < 5; i++) tell('Voice account', 'The account has no credits left.');
    tell('Voice', 'Speech failed twice in a row.');
    await wait(100);
    expect(await w.db.many(sql`select place, message, count from server_errors order by place desc`)).toEqual([
      { place: 'Voice account', message: 'The account has no credits left.', count: 1 },
      { place: 'Voice', message: 'Speech failed twice in a row.', count: 1 },
    ]);
  });

  it('shows it on the first page, without the things that pass by themselves', async () => {
    expect(await attention()).toEqual(['Voice account: The account has no credits left.']);
    await w.db.run(sql`update server_errors set count = 5 where place = 'Voice'`);
    expect(await attention()).toHaveLength(2);
    await w.db.run(sql`delete from server_errors where place = 'Voice'`);
  });

  it('sends one message about everything new, once a day', async () => {
    await recordError(w.db, 'GET /student/home', new Error('null is not an object'), 'r-1');
    await recordError(w.db, 'job report', new Error('the model was busy'));
    await w.db.run(sql`insert into jobs (kind, key, status) values ('report', 'a', 'failed'), ('report', 'b', 'failed')`);
    await watch(w.s);
    expect(w.mails).toHaveLength(1);
    expect(w.mails[0]).toMatchObject({ subject: 'NERV: 3 things need you' });
    expect(w.mails[0]!.text).toContain('- Voice account: The account has no credits left.');
    expect(w.mails[0]!.text).toContain('- Something failed inside the server (GET /student/home).');
    expect(w.mails[0]!.text).toContain('- 2 reports failed after several tries.');
    expect(w.mails[0]!.text).not.toContain('busy');
    await watch(w.s);
    expect(w.mails).toHaveLength(1);

    await w.db.run(sql`insert into jobs (kind, key, status) values ('clips', 'c', 'failed')`);
    await watch(w.s);
    expect(w.mails).toHaveLength(2);
    expect(w.mails[1]).toMatchObject({ subject: 'NERV: something needs you' });

    // The next day it is said again, as long as it is still true.
    await w.db.run(sql`update ops_events set created_at = now() - interval '25 hours'`);
    await w.db.run(sql`delete from jobs`);
    await watch(w.s);
    expect(w.mails).toHaveLength(3);
    expect(w.mails[2]!.text).not.toContain('reports');
  });

  it('tries again when the mail server did not take it, and is quiet without one', async () => {
    await w.db.run(sql`delete from ops_events`);
    const broken = { ...w.s, mail: { ...w.s.mail, send: () => Promise.reject(new Error('greylisted')) } };
    await watch(broken);
    expect(await w.db.one(sql`select ok, detail from ops_events where kind = 'alert'`)).toEqual({ ok: false, detail: 'The mail server did not take it: greylisted' });
    await watch({ ...w.s, mail: { ...w.s.mail, on: false } });
    expect(w.mails).toHaveLength(3);
    await watch(w.s);
    expect(w.mails).toHaveLength(4);
  });
});
