/** The learning agent: what it may keep about a student, and where it goes from there. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { learnAbout, readObserved } from '../learning/mind.js';
import type { KnowledgeView, StudentDetail } from '../../shared/views.js';
import { FakeModel, LONG_ANSWER, interview, makeInstitute, makeWorld, uuid, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
const plain = new FakeModel().observe;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());
beforeEach(() => {
  w.model.down = false;
  w.model.mark = () => 3;
  w.model.observe = plain;
});
const map = async (p: Person) => (await p.get('/learn/map')).body as KnowledgeView;
const idOf = async (memberId: string) => (await w.db.one<{ user_id: string }>(sql`select user_id from members where id = ${memberId}`))!.user_id;

describe('what is accepted from the model', () => {
  const topic = 'technical/buoyancy-and-floating';
  const a = { id: 'x', topic_id: topic, question: 'Why does a ship float?', answer: LONG_ANSWER, mark: 1, reason: '', institute_id: null };
  const idea = { answer: 'a1', name: 'Upthrust', state: 'gap', note: 'You mixed up weight and upthrust.', quote: 'it displaces water equal to its own weight', alsoTopic: '' };
  const read = (x: object, mark = 1) => readObserved({ ideas: [{ ...idea, ...x }] }, [{ ...a, topic_id: real, mark }], new Set())!;
  let real = topic;
  beforeAll(async () => {
    const { topicId } = await import('../../shared/learning.js');
    real = topicId('technical', 'buoyancy and floating');
  });

  it('keeps a quote only when it was said', () => {
    expect(read({ note: 'you mixed up weight and upthrust' }).seen[0]).toMatchObject({ note: 'You mixed up weight and upthrust.', name: 'upthrust', state: 'gap', quote: expect.stringContaining('displaces water') });
    expect(read({ quote: 'I like sailing in the summer' }).seen[0]!.quote).toBe('');
  });
  it('never goes against the mark', () => {
    expect(read({ state: 'solid' }, 0).seen).toEqual([]);
    expect(read({ state: 'gap' }, 4).seen).toEqual([]);
  });
  it('does not call something known without their own words', () => {
    expect(read({ state: 'solid', quote: '' }, 4)).toMatchObject({ seen: [], refused: 1 });
  });
  it('refuses what is private, unknown answers and other shapes', () => {
    expect(read({ note: 'You said your religion matters.' }).seen).toEqual([]);
    expect(read({ answer: 'a9' }).seen).toEqual([]);
    expect(readObserved({ hello: 1 }, [a], new Set())).toBeNull();
  });
});

describe('the training ground', () => {
  it('is empty and useful on the first day', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Empty Map Academy' });
    const m = await map(students[0]!.person);
    expect(m).toMatchObject({ ideas: [], mind: null, thinking: false });
    expect(m.topics.length).toBeGreaterThan(20);
    expect(m.links.length).toBeGreaterThan(10);
  });

  it('learns from an interview, moves with the next one, and carries it on into plans', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Map Academy', students: 2 });
    const p = students[0]!.person;
    w.model.mark = () => 1;
    w.model.observe = (said) => ({ ideas: said.map((x) => ({ answer: x.id, name: 'giving the reason', state: 'gap', note: 'You name it, but not why.', quote: 'displaces water equal', alsoTopic: '' })), habits: [{ text: 'stops after one sentence', good: false }] });
    await interview(p, { kind: 'mock' });
    const first = await map(p);
    expect(first.ideas.length).toBeGreaterThan(0);
    expect(first.ideas[0]).toMatchObject({ name: 'giving the reason', state: 'gap', first: 'gap', quote: expect.stringContaining('displaces') });
    expect(first.mind).toMatchObject({ message: expect.stringContaining('say why'), habits: [{ good: false }] });
    expect(first.mind!.focus.length).toBeGreaterThan(0);
    // What the interviewer is told is for the teacher, not for the student.
    expect(JSON.stringify(first)).not.toContain('Press on the reason');
    const uid = await idOf(students[0]!.id);
    const seen = (await owner.get(`/teach/students/${students[0]!.id}`)).body as StudentDetail;
    expect(seen.mind).toMatchObject({ brief: 'Press on the reason.' });
    expect(seen.ideas.length).toBe(first.ideas.length);

    // The next interview knows, and does not tell the browser what it knows.
    const before = w.model.prompts.length;
    const started = await p.post('/interviews', { kind: 'mock' });
    expect(started.text).not.toMatch(/Press on|not why|"known"|"focus"/);
    const saved = (await w.db.one<{ plan: unknown }>(sql`select plan from interviews where id = ${started.body.interview.id}`))!;
    expect(JSON.stringify(saved.plan)).toContain('not why');
    await p.post(`/interviews/${started.body.interview.id}/finish`);
    expect(w.model.prompts.length).toBe(before);

    // Practice asks about it and says what went wrong before.
    const { question } = (await p.get(`/practice?topic=${encodeURIComponent(first.ideas[0]!.topicId)}`)).body;
    expect(question.remember).toBe('You name it, but not why.');

    // Better answers move it, one step at a time.
    w.model.mark = () => 4;
    w.model.observe = (said) => ({ ideas: said.map((x) => ({ answer: x.id, name: 'Giving the reason', state: 'solid', note: 'You gave the reason.', quote: 'displaces water equal', alsoTopic: '' })), habits: [] });
    const topic = first.ideas[0]!.topicId;
    const here = async () => (await map(p)).ideas.find((i) => i.topicId === topic)!;
    for (let i = 0; i < 6; i++) {
      const q = (await p.get(`/practice?topic=${encodeURIComponent(topic)}`)).body.question;
      if (!q) break;
      await p.post('/practice', { attemptId: uuid(), questionId: q.id, answer: LONG_ANSWER });
    }
    await w.work();
    expect(await here()).toMatchObject({ state: 'solid', first: 'gap' });

    // Not right: it goes, and it does not come back.
    const { id } = await here();
    expect((await students[1]!.person.delete(`/learn/ideas/${id}`)).status).toBe(404);
    expect((await p.delete(`/learn/ideas/${id}`)).status).toBeLessThan(300);
    expect(await here()).toBeUndefined();
    await w.db.run(sql`update answer_marks set learned_at = null where user_id = ${uid} and source = 'practice'`);
    await learnAbout(w.db, w.model, uid);
    expect(await here()).toBeUndefined();
  }, 60_000);

  it('asks once more when most of it was made up, and then keeps what holds', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Doubt Academy' });
    const p = students[0]!.person;
    let asked = 0;
    w.model.observe = (said) => {
      asked += 1;
      return { ideas: said.map((x) => ({ answer: x.id, name: 'giving the reason', state: 'solid', note: 'Good.', quote: 'words nobody said here at all' })), habits: [] };
    };
    await interview(p);
    expect(asked).toBe(2);
    const m = await map(p);
    expect(m.ideas).toEqual([]);
    expect(m.mind).not.toBeNull();
  });

  it('waits for the model when it is away, and loses nothing', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Away Academy' });
    const p = students[0]!.person;
    await interview(p);
    const uid = await idOf(students[0]!.id);
    await w.db.run(sql`update answer_marks set learned_at = null where user_id = ${uid}`);
    await w.db.run(sql`delete from learner_minds where user_id = ${uid}`);
    w.model.down = true;
    await expect(learnAbout(w.db, w.model, uid)).rejects.toThrow();
    expect((await w.db.one<{ n: number }>(sql`select count(*)::int as n from answer_marks where user_id = ${uid} and learned_at is null`))!.n).toBeGreaterThan(0);
    w.model.down = false;
    expect((await map(p)).thinking).toBe(true);
    await w.work();
    expect(await map(p)).toMatchObject({ thinking: false, mind: { message: expect.any(String) } });
  });
});
