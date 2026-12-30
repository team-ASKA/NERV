/** The coach: what comes next, how far the map moves, and that nothing is lost or counted twice. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { moved, nextMove, readSaid } from '../learning/coach.js';
import { readReflected } from '../learning/mind.js';
import { stateOf } from '../../shared/graph.js';
import type { CoachView, KnowledgeView } from '../../shared/views.js';
import { makeInstitute, makeWorld, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());
beforeEach(() => {
  w.model.down = false;
  w.model.verdict = () => 'right';
});
const topicId = 'technical.electricity';
const start = async (name: string) => {
  const { students } = await makeInstitute(w, boss, { name, students: 2 });
  return { p: students[0]!.person, other: students[1]!.person };
};
const begin = async (p: Person, x: object = {}) => (await p.post('/learn/coach', { topicId, mode: 'teach', ...x })).body as CoachView;
const say = async (p: Person, v: CoachView, said = 'Because of the pressure.') => (await p.post(`/learn/coach/${v.id}`, { at: v.steps.length, said })).body as CoachView;
const map = async (p: Person) => (await p.get('/learn/map')).body as KnowledgeView;

describe('what comes next', () => {
  it('gives less help first and more later, and always ends', () => {
    const s = { rights: 0, misses: 1, said: 1 };
    expect(nextMove(s, 'partly')).toBe('hint');
    expect(nextMove(s, 'wrong')).toBe('simpler');
    expect(nextMove({ ...s, misses: 2 }, 'wrong')).toBe('show');
    expect(nextMove({ ...s, rights: 1 }, 'right')).toBe('apply');
    expect(nextMove({ ...s, rights: 2 }, 'right')).toBe('end');
    expect(nextMove(s, 'asked')).toBe('answer');
    expect(nextMove(s, 'unsafe')).toBe('correct');
    for (const v of ['right', 'partly', 'wrong', 'asked', 'off', 'unsafe'] as const) expect(nextMove({ rights: 0, misses: 9, said: 8 }, v)).toBe('end');
  });
  it('does not call an idea solid for repeating what was just explained', () => {
    const once = moved(0.1, 'right', 'explain');
    expect(stateOf(once)).toBe('shaky');
    expect(stateOf(moved(once, 'right', 'hint'))).toBe('shaky');
    expect(stateOf(moved(once, 'right', 'apply'))).toBe('solid');
    expect(moved(0.1, 'wrong', 'explain')).toBe(0.1);
    expect(stateOf(moved(0.9, 'unsafe', 'question'))).toBe('shaky');
  });
  it('needs a new question, and none at the end', () => {
    const x = { idea: 'series and parallel', say: 'Great!', ask: 'What happens to the other lamps?', keep: 'x' };
    expect(readSaid(x, 'hint', [])).toMatchObject({ say: 'Great.', keep: '' });
    expect(readSaid(x, 'hint', ['What happens to the other lamps?'])).toBeNull();
    expect(readSaid({ ...x, ask: '' }, 'hint', [])).toBeNull();
    expect(readSaid({ ...x, ask: '' }, 'end', [])).toMatchObject({ ask: '', keep: 'x' });
  });
  it('joins only ideas that are there', () => {
    const r = (ideas: unknown) => readReflected({ message: 'Go on.', pattern: { text: 'the reason is left out', ideas } }, [], 3)!.pattern;
    expect(r(['i1', 'i3', 'i9'])).toEqual({ text: 'The reason is left out.', ideas: [0, 2] });
    expect(r(['i1', 'i1'])).toBeNull();
    expect(r('i1')).toBeNull();
  });
});

describe('a sitting', () => {
  it('teaches, asks for more, ends, and moves the map', async () => {
    const { p, other } = await start('Coach Academy');
    const a = await begin(p);
    expect(a).toMatchObject({ done: false, state: null, steps: [{ by: 'coach', move: 'explain', ask: expect.any(String) }] });
    // Only the notes of this topic are what the coach may teach from.
    expect(w.model.prompts.at(-1)!.user).toContain('FACTS:');
    expect((await map(p)).open).toMatchObject({ id: a.id });

    const b = await say(p, a);
    expect(b).toMatchObject({ done: false, state: 'shaky', rights: 1 });
    expect(b.steps.at(-1)).toMatchObject({ move: 'apply' });
    // The same reply again, because the first answer got lost.
    expect((await p.post(`/learn/coach/${a.id}`, { at: 1, said: 'Because of the pressure.' })).body.steps.length).toBe(b.steps.length);

    const c = await say(p, b);
    expect(c).toMatchObject({ done: true, state: 'solid', keep: expect.stringContaining('A ship floats') });
    expect(c.steps.at(-1)).toMatchObject({ move: 'end', ask: '' });
    const m = await map(p);
    expect(m.open).toBeNull();
    expect(m.ideas).toMatchObject([{ topicId, state: 'solid', first: 'shaky', keep: expect.any(String) }]);
    expect(m.mind!.log[0]!.text).toContain('new situation');
    // The message is written again, because there is something new to say.
    expect(m.thinking).toBe(true);
    await w.work();
    expect(await map(p)).toMatchObject({ thinking: false, mind: { message: expect.stringContaining('say why') } });

    expect((await other.get(`/learn/coach/${a.id}`)).status).toBe(404);
    expect((await other.post(`/learn/coach/${a.id}`, { at: 1, said: 'x' })).status).toBe(404);
    const out = await p.get('/me/export');
    if (out.status === 200) expect(out.text).toContain('Because of the pressure.');
  });

  it('answers a question without counting it, and keeps nothing when the model is away', async () => {
    const { p } = await start('Coach Away Academy');
    w.model.verdict = () => 'asked';
    const a = await begin(p, { mode: 'test' });
    expect(a.steps[0]!.move).toBe('question');
    const b = await say(p, a, 'What is a circuit?');
    expect(b).toMatchObject({ rights: 0, state: null });
    expect(b.steps.at(-1)!.move).toBe('answer');
    w.model.down = true;
    expect((await p.post(`/learn/coach/${a.id}`, { at: b.steps.length, said: 'Now I know.' })).status).toBeGreaterThanOrEqual(500);
    expect((await p.post('/learn/coach', { topicId, mode: 'teach' })).status).toBeGreaterThanOrEqual(500);
    const n = await w.db.one<{ n: number }>(sql`select count(*)::int as n from coach_sessions where topic_id = ${topicId} and jsonb_array_length(steps) = 0`);
    expect(n!.n).toBe(0);
    expect((await p.get(`/learn/coach/${a.id}`)).body.steps.length).toBe(b.steps.length);
  });

  it('goes on after the idea was taken off the map, and does not bring it back', async () => {
    const { p } = await start('Coach Off Academy');
    w.model.verdict = () => 'wrong';
    const a = await say(p, await begin(p));
    expect(a.state).toBe('gap');
    await p.delete(`/learn/ideas/${a.ideaId}`);
    const b = await say(p, a);
    expect(b).toMatchObject({ state: null, done: false });
    expect((await map(p)).ideas).toEqual([]);
  });

  it('refuses topics outside the course and empty words', async () => {
    const { p } = await start('Coach Strict Academy');
    expect((await p.post('/learn/coach', { topicId: 'technical.magic', mode: 'teach' })).status).toBe(404);
    const a = await begin(p);
    expect((await p.post(`/learn/coach/${a.id}`, { at: 1, said: '   ' })).status).toBe(400);
  });
});
