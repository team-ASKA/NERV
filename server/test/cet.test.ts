/** The written test: drawing, the clock, saving, marking, work that is set, the teacher's view and the bank. */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { housekeeping } from '../jobs/index.js';
import { Cet } from '../learning/cet.js';
import { approveAll, exportContent, importContent } from '../learning/transfer.js';
import { checkAll } from '../ops/check.js';
import { day, makeInstitute, makeWorld, type Person, type World } from './harness.js';
import { packAnswers } from '../../shared/cet/engine.js';
import { PAPERS } from '../../shared/cet/papers.js';
import type { CetAttempt } from '../../shared/views.js';

let w: World;
let boss: Person;
let a: Awaited<ReturnType<typeof makeInstitute>>;
let p: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
  a = await makeInstitute(w, boss, { name: 'Paper Academy', students: 3 });
  p = a.students[0]!.person;
}, 60_000);
afterAll(() => w.close());
beforeEach(async () => {
  w.s.limiter.clear();
  await w.db.run(sql`delete from cet_attempts`);
  await w.db.run(sql`delete from cet_met`);
});

const start = async (who: Person, what: string, practice = false): Promise<CetAttempt> => {
  const r = await who.post('/cet/attempts', { what, practice });
  expect(r.status, r.text).toBe(201);
  return (await who.get(`/cet/attempts/${r.body.id}`)).body;
};
/** Which option is right, from the database: the browser is not told. */
const keys = async (id: string): Promise<number[]> => (await w.db.one<{ items: Array<{ a: number }> }>(sql`select items from cet_attempts where id = ${id}`))!.items.map((x) => x.a);
const pack = packAnswers;
const other = (n: number) => (n + 1) % 4;

describe('a paper', () => {
  it('has 200 questions and three hours, and gives nothing away before the end', async () => {
    const t = await start(p, 'imu-cet');
    expect(t.questions).toHaveLength(200);
    expect(t.questions.slice(0, 50).every((q) => q.subject === 'physics')).toBe(true);
    expect(new Set(t.questions.map((q) => q.text + q.options.slice().sort().join())).size).toBe(200);
    expect(Date.parse(t.endsAt!) - Date.parse(t.startedAt)).toBeGreaterThan(179.9 * 60_000);
    expect(JSON.stringify(t)).not.toMatch(/"right"|"solution"|"a":/);
    // Nor through the copy of one's own data, nor by asking for one solution.
    const copy = await p.get('/me/export');
    expect(copy.status).toBe(200);
    expect(copy.body.writtenTests[0].items).toBeNull();
    expect((await p.post(`/cet/attempts/${t.id}/check`, { n: 0, choice: 0 })).status).toBe(409);
    // The right one does not always stand in the same place.
    const k = await keys(t.id);
    for (const n of [0, 1, 2, 3]) expect(k.filter((x) => x === n).length).toBeGreaterThan(20);
  });

  it('is marked with a quarter off for a wrong answer', async () => {
    const t = await start(p, 'imu-cet-half');
    const k = await keys(t.id);
    const answers = k.map((right, i) => (i < 60 ? right : i < 80 ? other(right) : null));
    expect((await p.put(`/cet/attempts/${t.id}/answers`, { rev: 1, answers: pack(answers) })).body).toEqual({ rev: 1, over: false });
    expect((await p.post(`/cet/attempts/${t.id}/finish`)).status).toBe(200);
    const done: CetAttempt = (await p.get(`/cet/attempts/${t.id}`)).body;
    expect(done.result).toMatchObject({ total: 100, right: 60, wrong: 20, blank: 20, marks: 55, lost: 5, percent: 55 });
    expect(done.questions[0]).toMatchObject({ given: k[0], right: k[0], corrected: false });
    expect(done.questions[0]!.solution).toBeTruthy();
    // Doing it again changes nothing, and no answer can be added.
    await p.post(`/cet/attempts/${t.id}/finish`);
    expect((await p.put(`/cet/attempts/${t.id}/answers`, { rev: 2, answers: pack(k) })).body.over).toBe(true);
    expect((await p.get(`/cet/attempts/${t.id}`)).body.result.marks).toBe(55);
    const home = (await p.get('/cet')).body;
    expect(home.papers.find((x: { id: string }) => x.id === 'imu-cet-half')).toMatchObject({ best: 55, tries: 1, ready: true });
    expect(home).toMatchObject({ needed: true, week: 2, mistakes: 20, active: null });
    expect(home.past[0]).toMatchObject({ id: t.id, percent: 55, marks: 55, answered: 80, size: 100 });
    expect((await a.owner.get('/teach/students')).body.students.find((x: { id: string }) => x.id === a.students[0]!.id)).toMatchObject({ written: { done: 1, last: 55, best: 55 } });
    // It counts as a day of work.
    expect((await p.get('/learn')).body.streak).toBe(1);
  });

  it('is open once at a time, also when two are started together', async () => {
    const both = await Promise.all([p.post('/cet/attempts', { what: 'subject:physics' }), p.post('/cet/attempts', { what: 'subject:maths' })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await p.get('/cet')).body.active.name).toMatch(/Physics|Mathematics/);
  });

  it('keeps the newest answers when it is open in two windows', async () => {
    const t = await start(p, 'subject:english');
    const none = Array<number | null>(25).fill(null);
    const some = [1, ...none.slice(1)];
    const put = (rev: number, answers: Array<number | null>) => p.put(`/cet/attempts/${t.id}/answers`, { rev, answers: pack(answers) });
    expect((await put(1, some)).status).toBe(200);
    // The same once more, because the reply got lost.
    expect((await put(1, some)).status).toBe(200);
    expect((await put(1, none)).status).toBe(409);
    expect((await put(2, some.slice(1))).status).toBe(400);
    expect((await p.get(`/cet/attempts/${t.id}`)).body).toMatchObject({ rev: 1, questions: expect.arrayContaining([expect.objectContaining({ n: 0, given: 1 })]) });
  });

  it('ends when its time is over, with what was saved', async () => {
    const t = await start(p, 'subject:gk');
    const k = await keys(t.id);
    await p.put(`/cet/attempts/${t.id}/answers`, { rev: 1, answers: pack(k.map((x, i) => (i < 10 ? x : null))) });
    await w.db.run(sql`update cet_attempts set started_at = now() - interval '1 hour', ends_at = now() - interval '5 seconds' where id = ${t.id}`);
    // The last answer may still be on its way.
    expect((await p.put(`/cet/attempts/${t.id}/answers`, { rev: 2, answers: pack(k.map((x, i) => (i < 11 ? x : null))) })).body.over).toBe(false);
    await w.db.run(sql`update cet_attempts set ends_at = now() - interval '1 minute' where id = ${t.id}`);
    expect((await p.put(`/cet/attempts/${t.id}/answers`, { rev: 3, answers: pack(k) })).body.over).toBe(true);
    const done = (await p.get(`/cet/attempts/${t.id}`)).body;
    expect(done.result).toMatchObject({ right: 11, blank: 14, marks: 11 });
    expect(Date.parse(done.finishedAt)).toBe(Date.parse(done.endsAt));
    // One that nobody comes back to is closed by the clock, and then another can begin.
    const left = await start(p, 'subject:gk');
    await w.db.run(sql`update cet_attempts set ends_at = now() - interval '1 minute' where id = ${left.id}`);
    expect(await w.s.cet.closeLate()).toBe(1);
    expect((await w.db.one<{ percent: number }>(sql`select percent from cet_attempts where id = ${left.id}`))!.percent).toBe(0);
    await start(p, 'subject:gk');
  });

  it('refuses what does not exist', async () => {
    for (const what of ['imu-cet-99', 'subject:magic', 'topic:physics.magic', 'mistakes']) expect([what, (await p.post('/cet/attempts', { what })).status >= 400]).toEqual([what, true]);
    expect((await p.get('/cet/topics/physics.magic')).status).toBe(404);
  });
});

describe('practice', () => {
  it('shows each solution at once, keeps the first answer, and goes back to mistakes', async () => {
    const t = await start(p, 'topic:physics.motion');
    expect(t).toMatchObject({ kind: 'practice', endsAt: null, name: 'Motion and projectiles' });
    expect(JSON.stringify(t)).not.toMatch(/"right"|"solution"/);
    const k = await keys(t.id);
    const check = (n: number, choice: number) => p.post(`/cet/attempts/${t.id}/check`, { n, choice });
    const first = await check(0, other(k[0]!));
    expect(first.body).toMatchObject({ chosen: other(k[0]!), right: k[0] });
    expect(first.body.solution).toBeTruthy();
    // Now that it is known, the answer cannot be changed.
    expect((await check(0, k[0]!)).body.chosen).toBe(other(k[0]!));
    for (let n = 1; n < t.questions.length; n++) await check(n, k[n]!);
    const done = (await p.get(`/cet/attempts/${t.id}`)).body;
    expect(done.finishedAt).toBeTruthy();
    expect(done.result).toMatchObject({ right: 9, wrong: 1, marks: 9 });
    const topic = (await p.get('/cet/topics/physics.motion')).body.topic;
    expect(topic).toMatchObject({ right: 9, wrong: 1, standing: 'strong' });
    expect(topic.facts.length).toBeGreaterThan(2);

    const again = await start(p, 'mistakes');
    expect(again.questions).toHaveLength(1);
    expect(again.questions[0]!.text).toBe(t.questions[0]!.text);
    await p.post(`/cet/attempts/${again.id}/check`, { n: 0, choice: (await keys(again.id))[0] });
    expect((await p.post('/cet/attempts', { what: 'mistakes' })).status).toBe(409);
  });
});

describe('work that is set', () => {
  it('is done by the test it names, taken after it was set and not handed in empty', async () => {
    const set = await a.owner.post('/teach/assignments', { type: 'test', paper: 'subject:physics', dueOn: day(3), batchId: a.batchId });
    expect(set.status, set.text).toBe(201);
    expect(set.body.assignment).toMatchObject({ type: 'test', paper: 'subject:physics', title: 'Physics: 25 questions' });
    expect((await a.owner.post('/teach/assignments', { type: 'test', paper: 'subject:magic', dueOn: day(3), batchId: a.batchId })).status).toBe(400);
    const mine = async () => (await p.get('/learn')).body.assignments.find((x: { type: string }) => x.type === 'test');
    expect(await mine()).toMatchObject({ paper: 'subject:physics', doneAt: null });
    const empty = await start(p, 'subject:physics');
    await p.post(`/cet/attempts/${empty.id}/finish`);
    expect((await mine()).doneAt).toBeNull();
    const t = await start(p, 'subject:physics');
    await p.put(`/cet/attempts/${t.id}/answers`, { rev: 1, answers: pack(await keys(t.id)) });
    await p.post(`/cet/attempts/${t.id}/finish`);
    expect((await mine()).doneAt).toBeTruthy();
    const people = (await a.owner.get(`/teach/assignments/${set.body.assignment.id}`)).body.people;
    expect(people.find((x: { id: string }) => x.id === a.students[0]!.id)).toMatchObject({ attemptId: t.id, percent: 100 });
  });
});

describe('the teacher', () => {
  it('sees what the class misses, and every answer of a finished test', async () => {
    // Everybody gets the same three questions wrong.
    const ids = (await w.db.many<{ id: string }>(sql`select id from cet_questions where topic_id = 'maths.sets' order by id limit 5`)).map((x) => x.id);
    for (const s of a.students) {
      const uid = (await w.db.one<{ user_id: string }>(sql`select user_id from members where id = ${s.id}`))!.user_id;
      for (const [i, id] of ids.entries()) await w.db.run(sql`insert into cet_met (user_id, question_id, topic_id, last) values (${uid}, ${id}, 'maths.sets', ${i > 2})`);
    }
    const t = await start(p, 'subject:maths');
    expect((await a.owner.get(`/teach/cet/attempts/${t.id}`)).status).toBe(404);
    await p.put(`/cet/attempts/${t.id}/answers`, { rev: 1, answers: pack(await keys(t.id)) });
    await p.post(`/cet/attempts/${t.id}/finish`);
    const v = (await a.owner.get(`/teach/cet?batch=${a.batchId}`)).body;
    expect(v.missed).toHaveLength(3);
    expect(v.missed[0]).toMatchObject({ tried: 3, wrong: 3 });
    expect(v.topics.find((x: { id: string }) => x.id === 'maths.sets')).toMatchObject({ students: 3, weak: expect.any(Number) });
    expect(v.students.find((x: { id: string }) => x.id === a.students[0]!.id).papers[0]).toMatchObject({ id: t.id, percent: 100 });
    expect(v.students.find((x: { id: string }) => x.id === a.students[1]!.id)).toMatchObject({ papers: [], weak: ['Sets, relations and functions'], share: 40 });
    const one = (await a.owner.get(`/teach/cet/attempts/${t.id}`)).body;
    expect(one.student).toEqual({ id: a.students[0]!.id, name: 'Student 1' });
    expect(one.attempt.questions[0].solution).toBeTruthy();
  });
});

describe('the bank', () => {
  it('asks nothing on a live site before a person approved it', async () => {
    const strict = new Cet(w.db, { askDrafts: false });
    const me = { id: (await w.db.one<{ user_id: string }>(sql`select user_id from members where id = ${a.students[1]!.id}`))!.user_id, instituteId: a.id };
    await expect(strict.start(me, 'topic:maths.sets', true)).rejects.toMatchObject({ code: 'unavailable' });
    const bank = (await boss.get('/admin/cet')).body;
    expect(bank.questions.length).toBeGreaterThan(1_000);
    expect(bank.missing).toHaveLength(PAPERS.length);
    const own = bank.questions.filter((q: { topicId: string }) => q.topicId === 'maths.sets').map((q: { id: string; version: number }) => ({ id: q.id, version: q.version }));
    expect((await boss.post('/admin/cet/decide', { status: 'approved', items: [...own, { id: own[0].id, version: 9 }] })).body).toEqual({ saved: own.length, skipped: 1 });
    strict.forget();
    expect(await strict.start(me, 'topic:maths.sets', true)).toBeTruthy();
    await expect(strict.start(me, 'subject:maths', false)).rejects.toMatchObject({ code: 'unavailable' });
    await boss.post('/admin/cet/decide', { status: 'draft', items: own });
  });

  it('carries what was approved to another installation, and the newer decision wins there', async () => {
    const all = (await boss.get('/admin/cet')).body.questions as Array<{ id: string; version: number; topicId: string }>;
    const [one, two] = all.filter((q) => q.topicId === 'maths.sets') as [typeof all[number], typeof all[number]];
    await boss.post('/admin/cet/decide', { status: 'approved', items: [one, two].map(({ id, version }) => ({ id, version })) });
    const own = { topicId: 'gk.ships', level: 1, text: 'Our own question on ships?', options: ['One', 'Two', 'Three', 'Four'], answer: 2, solution: 'It is three.' };
    const { id } = (await boss.post('/admin/cet', own)).body;
    await boss.post('/admin/cet/decide', { status: 'approved', items: [{ id, version: 1 }] });
    await w.db.run(sql`update questions set status = 'approved', reviewed_at = now(), companies = '{msc,bsm}', seen_on = '2026-11-03' where id = (select min(id) from questions)`);
    // As it goes through a file.
    const file = JSON.parse(JSON.stringify(await exportContent(w.db)));
    expect(file.tests).toHaveLength(3);
    // "Another installation": this one, as it was before.
    await w.db.run(sql`delete from cet_questions where id = ${id}`);
    await w.db.run(sql`update cet_questions set status = 'draft', reviewed_at = null where id = ${one.id}`);
    await w.db.run(sql`update cet_questions set status = 'rejected', reviewed_at = now() + interval '1 hour' where id = ${two.id}`);
    await w.db.run(sql`update questions set status = 'draft', reviewed_at = null, companies = '{}', seen_on = null`);
    expect(await importContent(w.db, file)).toMatchObject({ questions: 1, tests: 2, testsKept: 1 });
    expect(await w.db.one(sql`select subject, options, answer, status, source from cet_questions where id = ${id}`)).toEqual({ subject: 'gk', options: own.options, answer: 2, status: 'approved', source: 'person' });
    expect((await w.db.one<{ status: string }>(sql`select status from cet_questions where id = ${two.id}`))!.status).toBe('rejected');
    expect(await w.db.one(sql`select status, companies, seen_on::text from questions where id = (select min(id) from questions)`)).toEqual({ status: 'approved', companies: ['msc', 'bsm'], seen_on: '2026-11-03' });
    // A file from before there was a written test.
    delete file.tests;
    expect(await importContent(w.db, file)).toMatchObject({ tests: 0, testsKept: 0 });
    await w.db.run(sql`update cet_questions set status = 'draft', reviewed_at = null`);
    w.s.cet.forget();
  });

  it('approves every draft on somebody’s word, and leaves alone what was turned down', async () => {
    const [no] = await w.db.many<{ id: string }>(sql`update cet_questions set status = 'rejected' where id = (select min(id) from cet_questions) returning id`);
    const [bare] = await w.db.many<{ id: string; key: string }>(sql`select id, key from questions order by id limit 1`);
    await w.db.run(sql`update questions set status = 'draft', key = case when id = ${bare!.id} then '' else key end`);
    const done = await approveAll(w.db, 'The teacher');
    expect(done).toMatchObject({ left: 1 });
    expect(done.questions).toBeGreaterThan(100);
    expect(await w.db.many(sql`select id from cet_questions where status <> 'approved'`)).toEqual([{ id: no!.id }]);
    expect(await w.db.one(sql`select detail from audit_log where action = 'cet.approved' and actor_name = 'Command line'`)).toEqual({ detail: { count: done.tests, onTheWordOf: 'The teacher' } });
    await w.db.run(sql`update cet_questions set status = 'draft', reviewed_at = null`);
    await w.db.run(sql`update questions set status = 'draft', reviewed_at = null, key = case when id = ${bare!.id} then ${bare!.key} else key end`);
    w.s.cet.forget();
  });

  it('says in the readiness check which papers cannot be taken yet', async () => {
    const live = { ...w.s, cfg: { ...w.s.cfg, production: true } };
    const look = async () => (await checkAll(live)).find((f) => f.name === 'Written test');
    expect(await look()).toMatchObject({ state: 'look', detail: expect.stringMatching(/^0 of \d[\d,]+ questions are approved\. These cannot be taken yet: IMU-CET, full paper;/) });
    await w.db.tx(async (t) => {
      await t.run(sql`update cet_questions set status = 'approved'`);
    });
    expect(await look()).toMatchObject({ state: 'ok', detail: expect.stringMatching(/Every paper can be taken\.$/) });
    await w.db.run(sql`update cet_questions set status = 'draft'`);
  });

  it('takes changes against the version that was read, and an edit goes back to draft', async () => {
    const q = (await boss.get('/admin/cet')).body.questions[0];
    const patch = (body: object) => boss.call('PATCH', `/admin/cet/${q.id}`, body);
    expect((await patch({ version: 1, status: 'approved' })).body).toEqual({ version: 1, status: 'approved' });
    expect((await patch({ version: 1, text: 'Quite another question?' })).body).toEqual({ version: 2, status: 'draft' });
    expect((await patch({ version: 1, text: 'Too late' })).status).toBe(409);
    expect((await patch({ version: 2, options: ['a', 'A', 'b', 'c'] })).body.error.field).toBe('options');
    // What a person changed is not written over when the server starts.
    expect(await w.s.cet.seed()).toBe(0);
    expect((await boss.get('/admin/cet')).body.questions.find((x: { id: string }) => x.id === q.id)).toMatchObject({ text: 'Quite another question?', version: 2 });
  });

  it('shows the right answer of today when a question was corrected after a test', async () => {
    const t = await start(p, 'topic:gk.ships');
    const id = (await w.db.one<{ q: string }>(sql`select items->0->>'q' as q from cet_attempts where id = ${t.id}`))!.q;
    const k = await keys(t.id);
    await p.post(`/cet/attempts/${t.id}/check`, { n: 0, choice: k[0] });
    const was = (await w.db.one<{ version: number; answer: number }>(sql`select version, answer from cet_questions where id = ${id}`))!;
    expect((await boss.call('PATCH', `/admin/cet/${id}`, { version: was.version, answer: (was.answer + 1) % 4 })).status).toBe(200);
    const now = (await p.get(`/cet/attempts/${t.id}`)).body.questions[0];
    expect(now.corrected).toBe(true);
    expect(now.right).not.toBe(k[0]);
  });

  it('takes in an institute’s own questions, and says which it could not', async () => {
    const good = { topicId: 'gk.ships', level: 1, text: 'What does a bulk carrier carry?', options: ['Loose dry cargo', 'Cars', 'Only liquids', 'Passengers'], answer: 0, solution: 'Ore, coal and grain, poured straight into the holds.' };
    const rows = [good, { ...good }, { ...good, text: 'No such topic?', topicId: 'gk.none' }, { ...good, text: 'Two alike?', options: ['a', 'b', 'b', 'c'] }];
    const dry = (await boss.post('/admin/cet/import', { rows, dryRun: true })).body;
    expect(dry).toEqual({ added: 1, skipped: [{ row: 2, reason: 'Already in the bank.' }, { row: 3, reason: 'Choose a topic.' }, { row: 4, reason: 'Two of the answers are the same.' }] });
    expect((await boss.post('/admin/cet/import', { rows })).body.added).toBe(1);
    expect((await boss.post('/admin/cet', good)).status).toBe(409);
    expect((await boss.post('/admin/cet', { ...good, text: 'And what does a tanker carry?' })).status).toBe(201);
  });
});

it('goes with the account', async () => {
  const s = a.students[2]!;
  const t = await start(s.person, 'subject:physics');
  await s.person.put(`/cet/attempts/${t.id}/answers`, { rev: 1, answers: pack(await keys(t.id)) });
  await s.person.post(`/cet/attempts/${t.id}/finish`);
  const uid = (await w.db.one<{ user_id: string }>(sql`select user_id from members where id = ${s.id}`))!.user_id;
  await housekeeping(w.db);
  expect((await w.db.one<{ n: number }>(sql`select count(*)::int as n from cet_met where user_id = ${uid}`))!.n).toBe(25);
  await w.db.run(sql`delete from users where id = ${uid}`);
  expect((await w.db.one<{ n: number }>(sql`select (select count(*) from cet_met where user_id = ${uid})::int + (select count(*) from cet_attempts where user_id = ${uid})::int as n`))!.n).toBe(0);
});
