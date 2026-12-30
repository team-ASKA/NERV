import { describe, expect, it } from 'vitest';
import { BUILDS_ON } from '../../../shared/graph';
import { TOPICS } from '../../../shared/learning';
import { around, layOut, names } from './mapLayout';

describe('the map', () => {
  const list = [...layOut(TOPICS, BUILDS_ON, 1.3).values()];
  it('is the same every time, with a place for every topic', () => {
    expect(list.length).toBe(TOPICS.length);
    expect([...layOut(TOPICS, BUILDS_ON, 1.3).values()]).toEqual(list);
    expect(list.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 700 && Math.abs(p.y) < 600)).toBe(true);
  });
  it.each([1.3, 0.9])('keeps the dots apart at %s', (aspect) => {
    const all = [...layOut(TOPICS, BUILDS_ON, aspect).values()];
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(36);
  });
  it('writes no name over another, and more of them when there is more room', () => {
    const wanted = list.map((p, i) => ({ ...p, text: TOPICS[i]!.name, r: 9, top: 9, must: i === 0 }));
    const small = names(wanted, 0.5);
    const large = names(wanted, 2);
    expect(small.size).toBeLessThan(large.size);
    expect(small.has(wanted[0]!.id)).toBe(true);
    expect(large.size).toBe(wanted.length);
  });
  it('sets ideas around their topic', () => {
    expect(around({ x: 0, y: 0 }, 1)[0]!.x).toBeCloseTo(0);
    expect(new Set(around({ x: 0, y: 0 }, 6).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size).toBe(6);
  });
});
