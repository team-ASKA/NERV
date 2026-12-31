/** The interviewer notices how somebody comes across and changes what it does: from the student's page to the report. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FACE_PARTS, type FacePart, type Look, type Mood, type Tone, type Usual } from '../../shared/mood.js';
import type { Round } from '../../shared/rounds.js';
import type { FromBrowser } from '../../shared/voice.js';
import { sql } from '../db/index.js';
import { TIMES } from '../voice/conversation.js';
import { LineClient, makeInstitute, makeWorld, uuid, wait, type Person, type World } from './harness.js';

let w: World;
let owner: Person;
let student: { person: Person; id: string };
/** Nobody has heard this one speak before. */
let fresh: { person: Person; id: string };
let userId: string;
const normal = { ...TIMES };
beforeAll(async () => {
  w = await makeWorld();
  const made = await makeInstitute(w, await w.admin(), { name: 'Mood Academy', students: 2, daily: 10 });
  owner = made.owner;
  student = made.students[0]!;
  fresh = made.students[1]!;
  userId = (await w.db.one<{ user_id: string }>(sql`select user_id from members where id = ${fresh.id}`))!.user_id;
}, 60_000);
afterAll(() => w.close());
const open: LineClient[] = [];
beforeEach(async () => {
  w.s.limiter.clear();
  await w.db.run(sql`delete from interviews`);
  await w.db.run(sql`delete from usuals`);
  await w.db.run(sql`update institutes set moods = true`);
  Object.assign(TIMES, normal);
  w.model.says = '[N] Good.';
  w.model.prompts.length = 0;
  w.speech.heard.length = 0;
  w.speech.spoken.length = 0;
  w.speech.manners.length = 0;
  w.speech.running = (t) => t;
});
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (l) => {
    l.close();
    await l.gone();
  }));
  await wait(30);
});

const DONE = 'Because the upthrust from the water equals the weight of the ship, so it stays afloat.';
const MAYBE = 'Maybe the water pushes it, I think, or something like that, but I am not sure about it.';
const REST: Record<FacePart, number> = { smile: 0.05, stretch: 0.012, press: 0.07, frown: 0.002, worry: 0.15, brows: 0.12, lowered: 0.06, squint: 0.28, wide: 0.012, chin: 0.03 };
type Signs = { tone: Tone | null; face: Look | null };
const look = (o: Partial<Record<FacePart, number>> = {}): Look => ({ looks: 8, parts: FACE_PARTS.map((p) => o[p] ?? REST[p]) });
const PLAIN: Signs = { tone: { ms: 4_000, pitch: 16, moves: 2, tilt: -13 }, face: look() };
const LIVELY: Signs = { tone: { ms: 4_000, pitch: 19, moves: 3.3, tilt: -9 }, face: look({ smile: 0.4 }) };
const TIGHT: Signs = { tone: { ms: 4_000, pitch: 20.5, moves: 1.2, tilt: -13 }, face: look({ wide: 0.06, frown: 0.04, brows: 0.04 }) };

async function begin(o: { moods?: boolean; typed?: boolean; by?: Person } = {}): Promise<{ id: string; round: Round; line: LineClient }> {
  const by = o.by ?? student.person;
  const r = await by.post('/interviews', { kind: 'drill', replace: true });
  if (r.status !== 201) throw new Error(r.text);
  const { id, plan } = r.body.interview as { id: string; plan: { rounds: Array<{ round: Round }> } };
  const round = plan.rounds[0]!.round;
  const line = await by.line(id);
  open.push(line);
  line.send({ t: 'start', round, typed: o.typed, ...(o.moods === undefined ? {} : { moods: o.moods }) });
  const first = await line.until('asked');
  await line.until('listen');
  if (first.at === 0) {
    const from = line.got.length;
    line.send({ t: 'type', id: uuid(), text: 'My name is Asha and I am preparing for the DNS course.' });
    await line.until('asked', (m) => m.at === 1, from);
    await line.until('listen', undefined, from);
    w.model.prompts.length = 0;
    w.speech.manners.length = 0;
  }
  return { id, round, line };
}
/** Says something in a certain way, and waits for what the interviewer says to it. */
async function say(line: LineClient, text: string, signs?: Signs) {
  const from = line.got.length;
  w.speech.heard.push(text);
  line.utter(undefined, 220, signs);
  const asked = await line.until('asked', undefined, from);
  await line.until('listen', undefined, from);
  const seen = line.got.slice(from).flatMap((m) => (m.t === 'mood' ? [m.mood] : []));
  return { asked, seen, mood: seen[seen.length - 1] as Mood | undefined, prompt: w.model.prompts.at(-1)!.user };
}
const kept = (id: string) => w.db.many<{ role: string; mood: Mood | null; purpose: string | null; slot: number }>(sql`select role, mood, purpose, slot from interview_turns where interview_id = ${id} and slot is not null order by seq`);

describe('the interviewer', () => {
  it('goes deeper with somebody enthusiastic, and then back to the plan', async () => {
    const { id, line } = await begin();
    await say(line, DONE, PLAIN);
    w.model.says = '[D] I like that. What happens when the water is less salty?';
    const r = await say(line, DONE, LIVELY);
    expect(r.mood).toMatchObject({ kind: 'keen', why: expect.arrayContaining(['lively']) });
    expect(r.prompt).toMatch(/HOW THEY CAME ACROSS IN THAT ANSWER: enthusiastic/);
    expect(r.prompt).toContain('[D] if the answer was right or mostly right');
    expect(r.asked).toMatchObject({ at: 2, followUp: true, purpose: 'deeper', text: 'I like that. What happens when the water is less salty?' });
    w.model.says = '[N] Good.';
    const next = await say(line, DONE, PLAIN);
    expect(next.asked).toMatchObject({ at: 3, followUp: false });
    expect(next.asked.purpose).toBeUndefined();
    const turns = await kept(id);
    expect(turns.filter((t) => t.role === 'candidate').map((t) => t.mood?.kind)).toEqual(['even', 'keen', 'even']);
    expect(turns.map((t) => t.purpose)).toEqual([null, null, null, null, 'deeper', null, null]);
  });

  it('gives a hint to somebody unsure, in a calmer voice and with more time to think', async () => {
    const { line } = await begin();
    await say(line, DONE, PLAIN);
    w.model.says = '[H] The water does push. What does the shape of the hull have to do with it?';
    w.speech.manners.length = 0;
    const from = Date.now();
    const r = await say(line, MAYBE, PLAIN);
    const slow = Date.now() - from;
    expect(r.mood).toMatchObject({ kind: 'unsure', why: expect.arrayContaining(['hedges']) });
    expect(r.prompt).toContain('[H] if anything was missing, wrong, vague or only guessed');
    expect(r.asked).toMatchObject({ at: 2, followUp: true, purpose: 'hint' });
    expect(w.speech.manners.length).toBeGreaterThan(0);
    for (const m of w.speech.manners) expect(m!.pace).toBeLessThan(1);
    // The same number of words, said as somebody who knows it.
    w.model.says = '[N] Good.';
    const again = Date.now();
    await say(line, 'The water pushes it up and the shape of the hull moves enough water to carry its weight.', PLAIN);
    expect(slow - (Date.now() - again)).toBeGreaterThan(120);
  });

  it('calms somebody nervous', async () => {
    const { line } = await begin();
    await say(line, DONE, PLAIN);
    const r = await say(line, `Sorry, sorry sir. ${DONE}`, TIGHT);
    expect(r.mood).toMatchObject({ kind: 'tense', why: expect.arrayContaining(['high', 'sorry']) });
    expect(r.prompt).toMatch(/CAME ACROSS IN THAT ANSWER: nervous/);
    expect(r.prompt).toContain('there is no hurry');
  });

  it('is told exactly what the student sees, and that is what is kept', async () => {
    const { id, line } = await begin();
    const from = line.got.length;
    // A long answer: signs keep coming while it goes on.
    w.speech.heard.push(DONE);
    line.send({ t: 'voice', on: true });
    line.speak();
    line.send({ t: 'signs', ...LIVELY });
    await line.until('mood', undefined, from);
    line.speak();
    line.send({ t: 'signs', ...LIVELY });
    line.send({ t: 'voice', on: false, silence: 220 });
    await line.until('asked', undefined, from);
    const seen = line.got.slice(from).flatMap((m) => (m.t === 'mood' ? [m.mood] : []));
    expect(seen.length).toBeGreaterThanOrEqual(3);
    const [, answer] = await kept(id);
    expect(answer!.mood).toEqual(seen.at(-1));
    // Not a word more after the answer was taken.
    const at = line.got.findIndex((m, i) => i >= from && m.t === 'answer');
    expect(line.got.slice(at).filter((m) => m.t === 'mood')).toHaveLength(1);
  });

  it('asks every planned question, however keen they are', async () => {
    const { id, line } = await begin();
    await say(line, DONE, PLAIN);
    w.model.says = '[D] Lovely. And why is that?';
    for (let i = 0; i < 20 && !line.got.some((m) => m.t === 'over'); i++) {
      const from = line.got.length;
      w.speech.heard.push(DONE);
      line.utter(undefined, 220, LIVELY);
      await line.next(['listen', 'over'], from);
    }
    await line.until('over');
    const asked = (await kept(id)).filter((t) => t.role === 'interviewer');
    expect(new Set(asked.filter((t) => !t.purpose).map((t) => t.slot)).size).toBe(5);
    const extra = asked.filter((t) => t.purpose === 'deeper').length;
    expect(extra).toBeGreaterThan(0);
    expect(extra).toBeLessThanOrEqual(3);
  }, 30_000);

  it('does not start more than there is time for', async () => {
    // Every planned question would need two hours.
    TIMES.perQuestion = 7_200_000;
    const { line } = await begin();
    w.model.says = '[D] Lovely. And why is that?';
    await say(line, DONE, PLAIN);
    const r = await say(line, DONE, LIVELY);
    expect(r.mood!.kind).toBe('keen');
    expect(r.prompt).not.toMatch(/^\[D\]/m);
    expect(r.asked.purpose).not.toBe('deeper');
  });
});

describe('what counts', () => {
  it('is not the sound of a cough', async () => {
    const { id, line } = await begin();
    await say(line, DONE, PLAIN);
    const from = line.got.length;
    // Nothing could be heard in it.
    w.speech.heard.push('');
    line.utter(undefined, 220, { tone: { ms: 3_000, pitch: 30, moves: 9, tilt: 10 }, face: null });
    // What was shown for it is taken back.
    expect((await line.until('mood', undefined, from)).mood.energy).toBeGreaterThan(0.5);
    expect((await line.until('mood', undefined, line.got.findIndex((m, i) => i >= from && m.t === 'mood') + 1)).mood).toMatchObject({ kind: 'even', energy: 0 });
    const r = await say(line, DONE, PLAIN);
    expect(r.mood!.kind).toBe('even');
    expect((await kept(id)).filter((t) => t.role === 'candidate')).toHaveLength(2);
  });

  it('is the whole answer when it went on after a pause', async () => {
    const { id, line } = await begin();
    await say(line, DONE, PLAIN);
    const from = line.got.length;
    w.speech.heard.push('I loved it because', 'the engine room was so interesting to me and to my brother.');
    line.utter(undefined, 220, LIVELY);
    await wait(500);
    line.utter(undefined, 220, LIVELY);
    await line.until('asked', undefined, from);
    const last = (await kept(id)).filter((t) => t.role === 'candidate').at(-1)!;
    expect(last.mood).toMatchObject({ kind: 'keen' });
    expect(last.mood!.why).toContain('eager');
  });

  it('is the words alone when they type', async () => {
    const { line } = await begin({ typed: true });
    const from = line.got.length;
    line.send({ t: 'type', id: uuid(), text: MAYBE });
    await line.until('asked', undefined, from);
    expect(line.got.slice(from).find((m) => m.t === 'mood')).toMatchObject({ mood: { kind: 'unsure' } });
    expect(w.model.prompts.at(-1)!.user).toMatch(/CAME ACROSS IN THAT ANSWER: unsure/);
  });

  it('is measured against how the same person usually is, also next time', async () => {
    const usual = async () => (await w.db.one<{ usual: Usual }>(sql`select usual from usuals where user_id = ${userId}`))?.usual;
    // A high voice and a face that always smiles.
    const own: Signs = { tone: { ms: 4_000, pitch: 25, moves: 2.8, tilt: -10 }, face: look({ smile: 0.3 }) };
    const first = await begin({ by: fresh.person });
    for (let i = 0; i < 3; i++) await say(first.line, DONE, own);
    first.line.send({ t: 'finish' });
    await first.line.until('over');
    const known = (await usual())!;
    expect(known.pitch![0]).toBeGreaterThan(1);
    expect(known.pitch![1]).toBeCloseTo(25, 0);
    // Numbers only, and nothing but the measures.
    expect(Object.keys(known).every((k) => [...FACE_PARTS, 'pitch', 'moves', 'tilt', 'delay', 'still', 'length'].includes(k as FacePart))).toBe(true);
    const second = await begin({ by: fresh.person });
    const r = await say(second.line, DONE, own);
    expect(r.mood!.kind).toBe('even');
    // And going back to what is ordinary for others is noticed in them.
    const low = await say(second.line, DONE, { tone: { ms: 4_000, pitch: 19.5, moves: 1.2, tilt: -17 }, face: look({ smile: 0, brows: 0.03 }) });
    expect(low.mood!.energy).toBeLessThan(-0.4);
  });

  it('must make sense', async () => {
    const { line } = await begin();
    line.send({ t: 'voice', on: true });
    line.send({ t: 'signs', tone: { ms: 4_000, pitch: 1e9, moves: 2, tilt: 0 }, face: null } as FromBrowser);
    expect((await line.gone()).code).toBe(4400);
    const again = await begin();
    again.line.send({ t: 'signs', tone: null, face: { looks: 3, parts: [1, 1] } });
    expect((await again.line.gone()).code).toBe(4400);
  });

  it('is nothing at all outside of speaking', async () => {
    const { line } = await begin();
    const from = line.got.length;
    line.send({ t: 'signs', ...LIVELY });
    line.send({ t: 'ping' });
    await line.until('pong', undefined, from);
    expect(line.got.slice(from).some((m) => m.t === 'mood')).toBe(false);
  });
});

describe('who decides', () => {
  const quiet = async (o: { moods?: boolean }) => {
    const { id, line } = await begin(o);
    w.model.says = '[N] Good.';
    const r = await say(line, MAYBE, LIVELY);
    expect(r.seen).toEqual([]);
    expect(r.prompt).not.toContain('CAME ACROSS');
    line.send({ t: 'finish' });
    await line.until('over');
    expect((await kept(id)).every((t) => t.mood === null)).toBe(true);
    await w.work();
    expect((await student.person.get(`/reports/${id}`)).body.report).toMatchObject({ across: null });
  };

  it('is the student', async () => {
    expect((await student.person.post('/interviews', { kind: 'drill', replace: true })).body.interview.moods).toBe(true);
    await quiet({ moods: false });
  });

  it('is the institute, for interviews that begin from then on', async () => {
    const before = await begin();
    expect((await student.person.put('/teach/moods', { on: false })).status).toBeGreaterThanOrEqual(403);
    expect((await owner.put('/teach/moods', { on: 'no' })).status).toBe(400);
    expect((await owner.put('/teach/moods', { on: false })).status).toBe(200);
    expect((await owner.get('/teach/overview')).body.institute.moods).toBe(false);
    expect((await owner.get('/teach/log')).body.items[0]).toMatchObject({ action: 'institute.moods_off' });
    // The one that is open keeps what it began with.
    expect((await say(before.line, MAYBE, PLAIN)).mood).toMatchObject({ kind: 'unsure' });
    expect((await student.person.post('/interviews', { kind: 'drill', replace: true })).body.interview.moods).toBe(false);
    await quiet({ moods: true });
    expect((await owner.put('/teach/moods', { on: true })).status).toBe(200);
    expect((await owner.get('/teach/log')).body.items[0]).toMatchObject({ action: 'institute.moods_on' });
  });
});

describe('afterwards', () => {
  it('shows each answer and what stands out, and keeps it from the marker', async () => {
    const { id, round, line } = await begin();
    await say(line, DONE, PLAIN);
    w.model.says = '[H] Something does push. What is it?';
    await say(line, MAYBE, PLAIN);
    w.model.says = '[N] Good.';
    await say(line, DONE, PLAIN);
    w.model.says = '[D] I like that. Why?';
    await say(line, DONE, LIVELY);
    w.model.says = '[N] Good.';
    await say(line, DONE, PLAIN);
    w.model.prompts.length = 0;
    w.model.mark = (x) => (x === `${round}-1` ? 2 : 4);
    line.send({ t: 'finish' });
    await line.until('over');
    await w.work();
    const marking = w.model.prompts.find((p) => p.user.includes('<answer id='))!;
    expect(marking.user).toContain('Interviewer (a hint): Something does push. What is it?');
    expect(marking.user).toContain('Interviewer (a bonus question, beyond the marking points): I like that. Why?');
    expect(`${marking.system}\n${marking.user}`).not.toMatch(/came across|enthusiastic|unsure|nervous|mood/i);

    const { report } = (await student.person.get(`/reports/${id}`)).body;
    expect(report.answers.map((a: { steps: Array<{ kind: string; then: string | null }> }) => a.steps.map((s) => [s.kind, s.then]))).toEqual([
      [['even', null]],
      [['unsure', 'hint'], ['even', null]],
      [['keen', 'deeper'], ['even', null]],
    ]);
    expect(report.across.times).toEqual({ even: 3, unsure: 1, keen: 1 });
    // Right, and yet it did not sound like it.
    expect(report.across.findings).toEqual([{ type: 'doubted', answers: [1] }, { type: 'keen', answers: [2] }]);
    // Their teacher sees the same.
    expect((await owner.get(`/teach/reports/${id}`)).body.report.across).toEqual(report.across);
  });

  it('is in their copy of the data, and goes with their account', async () => {
    const { line } = await begin({ by: fresh.person });
    await say(line, DONE, PLAIN);
    line.send({ t: 'finish' });
    await line.until('over');
    const copy = (await fresh.person.get('/me/export')).body;
    expect(copy.usualVoiceAndFace.usual.pitch[1]).toBeCloseTo(16, 0);
    expect(copy.transcripts.find((t: { role: string }) => t.role === 'candidate').mood).toMatchObject({ kind: 'even' });
    await w.db.run(sql`insert into users (id, name, email) values (${'00000000-0000-4000-8000-00000000abcd'}, 'Other', 'other@nerv.test')`);
    await w.db.run(sql`insert into usuals (user_id, usual) values (${'00000000-0000-4000-8000-00000000abcd'}, '{}')`);
    await w.db.run(sql`delete from users where email = 'other@nerv.test'`);
    const left = (await w.db.many<{ user_id: string }>(sql`select user_id from usuals`)).map((r) => r.user_id);
    expect(left).toContain(userId);
    expect(left).not.toContain('00000000-0000-4000-8000-00000000abcd');
  });
});
