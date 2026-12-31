import { describe, expect, it } from 'vitest';
import { MOODS, type Mood } from '../../shared/mood';
import { PANELISTS } from '../../shared/panel';
import { existsSync } from 'node:fs';
import { expressionFor, feelingFor, headOf, photoOf, postureOf } from './face';
import { Pace } from './pace';
import { Life } from '../../vendor/avatarz/src/life/index';
import { VISEME_INDEX, createFrame } from '../../vendor/avatarz/src/types';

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

  it('blends conversational mood, posture, panelist character, and vocal prosody without exceeding 1', () => {
    const thinking = expressionFor('chief', { floor: 'nobody', by: 'chief', mood: null });
    expect(thinking.thoughtful).toBeGreaterThan(0.4);
    const activeListen = expressionFor('hr', { floor: 'you', by: 'hr', mood: null, talking: true });
    const idleListen = expressionFor('hr', { floor: 'you', by: 'hr', mood: null, talking: false });
    expect(activeListen.warm!).toBeGreaterThan(idleListen.warm!);
    const speaking = expressionFor('hr', { floor: 'them', by: 'hr', mood: mood('tense', 1), purpose: 'hint' }, { amused: 0.4, warm: 0.6 });
    expect(speaking.warm!).toBeGreaterThan(0.5);
    expect(speaking.amused!).toBeGreaterThan(0.3);
    for (const v of Object.values(speaking)) expect(v).toBeLessThanOrEqual(1);
  });

  it('produces visible head nods and speech emphasis beats on the neck chain', () => {
    const life = new Life();
    life.setState('listening');
    life.setListeningActive(true);
    let maxPitch = 0;
    for (let i = 0; i < 120; i++) {
      life.frame(createFrame(), 1 / 60);
      const pose = life.head.pose(['neck', 'head'], 1 / 60, life.t, 'listening', null, 0, 0, 0, true);
      const totalPitchDeg = ((pose.neck![0] + pose.head![0]) * 180) / Math.PI;
      maxPitch = Math.max(maxPitch, Math.abs(totalPitchDeg));
    }
    expect(maxPitch).toBeGreaterThan(1.2);
  });
});

describe('the mouth', () => {
  // Phones draw 20 to 40 pictures a second. The lips once swung without end below 48.
  it.each([60, 40, 30, 20, 10])('moves with the voice and holds still after it, at %i pictures a second', (fps) => {
    const life = new Life();
    const heard = createFrame();
    const jaw: Array<{ at: number; open: number; smile: number }> = [];
    for (let i = 0; i < fps * 6; i++) {
      const at = i / fps;
      const talking = at < 3;
      heard.visemes.fill(0);
      heard.visemes[talking ? (Math.floor(at * 5) % 2 ? VISEME_INDEX.aa : VISEME_INDEX.PP) : 0] = 1;
      heard.energy = talking ? 0.8 : 0;
      heard.speaking = talking;
      life.frame(heard, 1 / fps);
      jaw.push({ at, open: life.weights.jawOpen!, smile: life.weights.mouthSmileLeft! });
    }
    const range = (from: number, to: number, of: 'open' | 'smile') => {
      const x = jaw.filter((j) => j.at >= from && j.at < to).map((j) => j[of]);
      return Math.max(...x) - Math.min(...x);
    };
    expect(range(1, 3, 'open')).toBeGreaterThan(0.1);
    expect(range(4, 6, 'open')).toBeLessThan(0.005);
    expect(range(4, 6, 'smile')).toBeLessThan(0.03);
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
