import { describe, expect, it } from 'vitest';
import { BUILDS_ON, candidates, firstStrength, need, nextStrength, stateOf } from './graph';
import { TOPICS, topicById, topicId, type Mastery } from './learning';

const FLUIDS = topicId('technical', 'pressure and fluids');
const FLOAT = topicId('technical', 'buoyancy and floating');
const all = TOPICS.map((t) => t.id);

describe('the map of topics', () => {
  it('joins only topics that exist, each pair once, and never in a circle', () => {
    for (const [a, b] of BUILDS_ON) {
      expect(topicById(a), a).toBeTruthy();
      expect(topicById(b), b).toBeTruthy();
    }
    expect(new Set(BUILDS_ON.map((x) => x.join('>'))).size).toBe(BUILDS_ON.length);
    const reach = (from: string, seen: string[] = []): void => {
      expect(seen, `${from} comes round again`).not.toContain(from);
      for (const [a, b] of BUILDS_ON) if (a === from) reach(b, [...seen, from]);
    };
    all.forEach((id) => reach(id));
  });
});

describe('an idea', () => {
  it('stands as it was first seen, and takes more than one good answer to settle after a gap', () => {
    for (const s of ['solid', 'shaky', 'gap'] as const) expect(stateOf(firstStrength(s))).toBe(s);
    const once = nextStrength(firstStrength('gap'), 'solid');
    expect(stateOf(once)).toBe('shaky');
    expect(stateOf(nextStrength(once, 'solid'))).toBe('solid');
  });
});

describe('what to work on', () => {
  const weak: Mastery = { ...({} as Mastery), attempts: 5, score: 0.2, dueAt: null } as Mastery;
  it('is nothing when nothing is known to be wrong', () => {
    expect(candidates(all, new Map(), [])).toEqual([]);
    expect(need(FLOAT, new Map(), [{ topicId: FLOAT, strength: 0.9 }])).toBe(0);
  });
  it('puts the topic that carries another one first', () => {
    const got = candidates(all, new Map([[FLUIDS, weak], [FLOAT, weak]]), []);
    expect(got.map((x) => x.topicId)).toEqual([FLUIDS, FLOAT]);
    expect(got[0]!.under).toEqual([FLOAT]);
  });
  it('stays inside the course', () => {
    expect(candidates([FLOAT], new Map([[FLUIDS, weak], [FLOAT, weak]]), []).map((x) => x.topicId)).toEqual([FLOAT]);
  });
});
