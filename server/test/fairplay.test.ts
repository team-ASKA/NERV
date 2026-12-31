/** The fair play check from the student's page to the teacher's list. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FairPlay, Seen } from '../../shared/watch.js';
import type { SessionKind } from '../../shared/learning.js';
import type { Round } from '../../shared/rounds.js';
import type { FromBrowser } from '../../shared/voice.js';
import { sql } from '../db/index.js';
import { LineClient, makeInstitute, makeWorld, uuid, wait, type Person, type World } from './harness.js';

let w: World;
let owner: Person;
let student: { person: Person; id: string };
beforeAll(async () => {
  w = await makeWorld();
  const made = await makeInstitute(w, await w.admin(), { name: 'Fair Academy', students: 1, daily: 10 });
  owner = made.owner;
  student = made.students[0]!;
}, 60_000);
afterAll(() => w.close());
const open: LineClient[] = [];
beforeEach(async () => {
  w.s.limiter.clear();
  await w.db.run(sql`delete from interviews`);
});
afterEach(() => {
  for (const l of open.splice(0)) l.close();
});

const choose = async (level: FairPlay) => expect((await owner.put('/teach/fair-play', { level })).status).toBe(200);
type Notice = Extract<FromBrowser, { t: 'notice' }>;
const notice = (kind: Notice['kind'], ago: number, lasted: number | null, id: string = uuid()): Notice => ({ t: 'notice', id, kind, ago, lasted });
const saw = (camera: Seen['camera'], watched: number, seen: number, faced: number): FromBrowser => ({ t: 'seen', camera, watched, seen, faced });
const kept = (id: string) => w.db.many<{ id: string; kind: string; round: string; slot: number | null; at_ms: number; seconds: number | null }>(sql`select id, kind, round, slot, at_ms, seconds from interview_notices where interview_id = ${id} order by created_at, at_ms`);

async function begin(kind: SessionKind = 'drill', tab: string = uuid()): Promise<{ id: string; rounds: Round[]; watch: string | null; line: LineClient; tab: string }> {
  const r = await student.person.post('/interviews', { kind, replace: true });
  if (r.status !== 201) throw new Error(r.text);
  const { id, plan, watch } = r.body.interview as { id: string; plan: { rounds: Array<{ round: Round }> }; watch: string | null };
  const rounds = plan.rounds.map((x) => x.round);
  const line = await enter(id, rounds[0]!, tab);
  const first = line.got.find((m) => m.t === 'asked');
  if (first && first.t === 'asked' && first.at === 0) {
    const from = line.got.length;
    line.send({ t: 'type', id: uuid(), text: 'My name is Asha and I am preparing for the DNS course.' });
    await line.until('asked', (m) => m.at === 1, from);
    await line.until('listen', undefined, from);
  }
  return { id, rounds, watch, line, tab };
}
async function enter(id: string, round: Round, tab: string = uuid()): Promise<LineClient> {
  const line = await student.person.line(id);
  open.push(line);
  line.send({ t: 'start', round, typed: true, tab });
  await line.until('listen');
  return line;
}
const type = async (line: LineClient, n: number) => {
  const from = line.got.length;
  line.send({ t: 'type', id: uuid(), text: `Answer ${n}: the ship floats because the upthrust balances its weight, so it stays up.` });
  await line.until('listen', undefined, from);
};
const finish = async (line: LineClient) => {
  line.send({ t: 'finish' });
  await line.until('over');
};
const report = async (id: string) => (await student.person.get(`/reports/${id}`)).body.report.fairPlay;

describe('what is watched', () => {
  it('is what the institute chose when the interview began', async () => {
    const start = async (kind: SessionKind) => (await student.person.post('/interviews', { kind, replace: true })).body.interview.watch;
    // The page always and the camera in full mocks, unless they choose something else.
    expect([await start('drill'), await start('round'), await start('mock')]).toEqual(['page', 'page', 'camera']);
    await choose('all');
    expect(await start('drill')).toBe('camera');
    await choose('off');
    const open = (await student.person.get('/learn')).body.active.id as string;
    // The one that is open keeps what it began with.
    expect((await student.person.get(`/interviews/${open}`)).body.interview.watch).toBe('camera');
    expect(await start('mock')).toBeNull();
    await choose('mocks');
    expect((await owner.get('/teach/overview')).body.institute.fairPlay).toBe('mocks');
    expect((await owner.put('/teach/fair-play', { level: 'always' })).status).toBe(400);
    expect((await student.person.put('/teach/fair-play', { level: 'off' })).status).toBeGreaterThanOrEqual(403);
    expect((await owner.get('/teach/log')).body.items[0]).toMatchObject({ action: 'institute.fair_play', detail: { level: 'mocks' } });
  });
});

describe('a notice', () => {
  it('is kept at once, with its question, and gets its length later', async () => {
    const { id, rounds, line } = await begin();
    await type(line, 1);
    const n = notice('left', 400, null);
    line.send(n);
    expect(await line.until('noted')).toEqual({ t: 'noted', id: n.id, over: false });
    const [first] = await kept(id);
    expect(first).toMatchObject({ id: n.id, kind: 'left', round: rounds[0], slot: 1, seconds: null });
    line.send({ ...n, ago: 9_000, lasted: 8_600 });
    // Sent again after a lost connection, first the beginning and then the end.
    line.send({ ...n, ago: 9_100 });
    line.send({ ...n, ago: 9_200, lasted: 8_600 });
    await line.until('noted', (m) => m.over);
    await wait(50);
    expect(await kept(id)).toEqual([{ ...first, seconds: 9 }]);
  });

  it('is not taken when nothing is watched, and nonsense ends the call', async () => {
    await choose('off');
    const { id, line } = await begin();
    line.send(notice('left', 0, null));
    line.send(saw('on', 5_000, 5_000, 5_000));
    await type(line, 1);
    expect(await kept(id)).toEqual([]);
    expect(line.got.some((m) => m.t === 'noted')).toBe(false);
    await finish(line);
    await w.work();
    expect(await report(id)).toBeNull();
    await choose('mocks');
    const other = await begin();
    // Only the server itself can say that a page was closed.
    other.line.send({ t: 'notice', id: uuid(), kind: 'away' as 'left', ago: 0, lasted: 0 });
    expect((await other.line.gone()).code).toBe(4400);
  });

  it('stops at a hundred in a round, and still ends the ones it has', async () => {
    const { id, line } = await begin();
    const all = Array.from({ length: 130 }, () => notice('window', 3_000, null));
    for (const n of all) line.send(n);
    await line.until('noted', (m) => m.id === all[129]!.id);
    line.send({ ...all[0]!, lasted: 4_000 });
    await line.until('noted', (m) => m.over);
    const rows = await kept(id);
    expect(rows).toHaveLength(100);
    expect(rows.find((r) => r.id === all[0]!.id)!.seconds).toBe(4);
  });

  it('is made by the server when the page was closed in the middle of a round, but not for a reload', async () => {
    const { id, rounds, line, tab } = await begin();
    const [early, closing] = [notice('left', 0, null), notice('left', 0, null)];
    line.send(early);
    await line.until('noted');
    line.close();
    await line.gone();
    const past = (seconds: number) => w.db.run(sql`update interview_rounds set updated_at = now() - make_interval(secs => ${seconds}) where interview_id = ${id}`);
    const clock = (seconds: number) => w.db.run(sql`update interview_rounds set elapsed_ms = ${seconds * 1000} where interview_id = ${id}`);
    const until = async (n: number) => {
      for (let i = 0; i < 100 && (await kept(id)).length < n; i++) await wait(20);
      return kept(id);
    };
    await wait(100);
    // The same page again, half a minute into the round: the connection was lost, and the page itself knows what happened.
    await past(60);
    await clock(30);
    const same = await enter(id, rounds[0]!, tab);
    expect(await kept(id)).toHaveLength(1);
    // Closing the page is also "left the page", for a moment.
    const from = same.got.length;
    same.send(closing);
    await same.until('noted', undefined, from);
    same.close();
    await same.gone();
    await wait(100);
    expect(await kept(id)).toHaveLength(2);
    // Another page, a moment later.
    await past(4);
    const reload = await enter(id, rounds[0]!);
    // What was going on when the old page went away is over, and the closing itself does not count.
    const [first, ...rest] = await kept(id);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ id: early.id, kind: 'left' });
    expect(first!.seconds).toBeGreaterThanOrEqual(29);
    reload.close();
    await reload.gone();
    await wait(100);
    await past(95);
    await enter(id, rounds[0]!);
    const rows = await until(2);
    expect(rows[1]).toMatchObject({ kind: 'away', slot: 0 });
    expect(rows[1]!.seconds).toBeGreaterThanOrEqual(95);
  });
});

describe('the report', () => {
  it('shows both the same, points the teacher at it, and is closed by looking', async () => {
    const { id, rounds, line } = await begin('mock');
    line.send(saw('on', 40_000, 39_000, 30_000));
    await type(line, 1);
    line.send(saw('on', 40_000, 38_000, 31_000));
    line.send(notice('company', 9_000, 8_000));
    line.send(notice('aside', 6_000, null));
    await line.until('noted', (m) => !m.over);
    line.send({ t: 'finish' });
    await line.until('over');
    const second = await enter(id, rounds[1]!);
    second.send(saw('on', 20_000, 20_000, 20_000));
    second.send(notice('left', 3_000, 2_600));
    await second.until('noted');
    await type(second, 1);
    await finish(second);
    expect((await student.person.post(`/interviews/${id}/finish`)).body.outcome).toBe('reported');
    await w.work();

    const mine = await report(id);
    expect(mine).toMatchObject({ watch: 'camera', camera: { camera: 'on', watched: 100_000, seen: 97_000, faced: 81_000 }, look: ['company'], state: 'look' });
    expect(mine.notices.map((n: { kind: string; round: string; question: number }) => [n.kind, n.round, n.question]).sort()).toEqual([['aside', rounds[0], 2], ['company', rounds[0], 2], ['left', rounds[1], 1]].sort());
    // Nobody said how long the look away lasted, so it lasted until the round was over.
    expect(mine.notices.find((n: { kind: string }) => n.kind === 'aside').seconds).toBeGreaterThanOrEqual(0);
    const theirs = (await owner.get(`/teach/reports/${id}`)).body.report;
    expect(theirs.fairPlay).toEqual(mine);
    // Marks know nothing of it.
    expect(theirs.answers.map((a: { mark: number }) => a.mark)).toEqual([3, 3]);

    const reasons = async () => ((await owner.get('/teach/overview')).body.attention as Array<{ id: string; reason: string }>).filter((a) => a.id === student.id).map((a) => a.reason);
    expect(await reasons()).toEqual(['fair_play']);
    const line1 = async () => (await owner.get(`/teach/students/${student.id}`)).body.interviews[0].fairPlay;
    expect(await line1()).toBe('look');
    expect((await student.person.post(`/teach/reports/${id}/fair-play`)).status).toBeGreaterThanOrEqual(403);
    for (let i = 0; i < 2; i++) expect((await owner.post(`/teach/reports/${id}/fair-play`)).status).toBe(200);
    expect(await reasons()).not.toContain('fair_play');
    expect(await line1()).toBe('seen');
    expect((await report(id)).state).toBe('seen');
    const log = (await owner.get('/teach/log')).body.items as Array<{ action: string }>;
    expect(log.filter((l) => l.action === 'report.fair_play')).toHaveLength(1);

    const own = (await student.person.get('/me/export')).body.fairPlay;
    expect(own.notices).toHaveLength(3);
    expect(own.camera).toHaveLength(2);
  });

  it('leaves an ordinary interview alone, and says when the camera was off', async () => {
    const quiet = await begin('mock');
    quiet.line.send(saw('on', 5_000, 5_000, 5_000));
    quiet.line.send(notice('aside', 7_000, 6_000));
    await type(quiet.line, 1);
    await finish(quiet.line);
    await student.person.post(`/interviews/${quiet.id}/finish`);
    await w.work();
    expect(await report(quiet.id)).toMatchObject({ look: [], state: 'clear' });

    const dark = await begin('mock');
    dark.line.send(saw('off', 0, 0, 0));
    await type(dark.line, 1);
    await finish(dark.line);
    await student.person.post(`/interviews/${dark.id}/finish`);
    await w.work();
    expect(await report(dark.id)).toMatchObject({ camera: { camera: 'off' }, notices: [], look: [], state: 'look' });
  });
});
