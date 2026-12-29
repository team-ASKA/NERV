import { describe, expect, it } from 'vitest';
import { MOODS, type Mood } from '../../shared/mood';
import { PANELISTS } from '../../shared/panel';
import { existsSync } from 'node:fs';
import { feelingFor, headOf, photoOf, postureOf } from './face';
import { Pace } from './pace';

const mood = (kind: Mood['kind'], trust: number): Mood => ({ kind, trust, energy: 0, sureness: 0, calm: 0, why: [] });

describe('a face at the table', () => {
  it('speaks only when it is their turn, thinks when an answer is with them, and listens to the student', () => {
    expect(PANELISTS.map((p) => postureOf(p, { floor: 'them', by: 'chief', mood: null }))).toEqual(['active', 'speaking', 'active']);
    expect(PANELISTS.map((p) => postureOf(p, { floor: 'nobody', by: 'chief', mood: null }))).toEqual(['active', 'thinking', 'active']);
    expect(PANELISTS.map((p) => postureOf(p, { floor: 'you', by: 'chief', mood: null }))).toEqual(['listening', 'listening', 'listening']);
  });

  it('is friendlier to a nervous student, and less so when the reading is weak', () => {
    expect(feelingFor(mood('tense', 1)).warm).toBeGreaterThan(feelingFor(mood('even', 1)).warm!);
    expect(feelingFor(mood('tense', 0.2)).warm).toBeLessThan(feelingFor(mood('tense', 1)).warm!);
    for (const kind of MOODS) for (const v of Object.values(feelingFor(mood(kind, 1)))) expect(v).toBeLessThanOrEqual(1);
  });

  it('has a head and a photograph for everybody', () => {
    for (const p of PANELISTS) expect([headOf(p), photoOf(p)].map((f) => existsSync(`public${f}`))).toEqual([true, true]);
  });
});

describe('the pace of drawing', () => {
  const run = (pace: Pace, gap: number, ms: number) => {
    const said = new Set<string>();
    for (let t = 0; t < ms; t += gap) said.add(pace.tick(gap));
    said.delete('fine');
    return [...said];
  };

  it('leaves a device that keeps up alone', () => expect(run(new Pace(), 33, 30_000)).toEqual([]));

  it('draws less on a slow device, and stops if that does not help', () => {
    const pace = new Pace();
    expect(run(pace, 80, 3_200)).toEqual(['less']);
    expect(run(pace, 80, 3_200)).toEqual(['stop']);
  });

  it('stays when drawing less was enough', () => {
    const pace = new Pace();
    expect(run(pace, 80, 3_200)).toEqual(['less']);
    expect(run(pace, 30, 20_000)).toEqual([]);
  });

  it('does not judge a page that was hidden', () => expect(run(new Pace(), 1_000, 60_000)).toEqual([]));
});
