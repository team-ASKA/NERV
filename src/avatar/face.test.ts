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
    expect(maxPitch).toBeLessThanOrEqual(6.51);
  });

  it('keeps head rotations strictly bounded even under hammered impulses, skipped renders, and varying frame rates', () => {
    const DEG = Math.PI / 180;
    for (const dt of [1 / 144, 1 / 60, 1 / 30, 1 / 15, 0.1]) {
      const life = new Life();
      life.setState('speaking');
      const f = createFrame();
      f.speaking = true;
      f.energy = 0.9;
      f.visemes[VISEME_INDEX.aa] = 1;
      for (let i = 0; i < 300; i++) {
        // Hammer impulses every frame, including across frames where neckPose is never called (skipped renders).
        life.head.speechBeat(life.t);
        life.head.nod(life.t, true);
        life.head.breath();
        life.frame(f, dt);
        if (i % 7 === 0) {
          const pose = life.neckPose(['neck', 'head']);
          const pitch = pose.neck![0] + pose.head![0];
          const yaw = pose.neck![1] + pose.head![1];
          const roll = pose.neck![2] + pose.head![2];
          expect(Number.isFinite(pitch)).toBe(true);
          expect(Number.isFinite(yaw)).toBe(true);
          expect(Number.isFinite(roll)).toBe(true);
          expect(pitch).toBeGreaterThanOrEqual(-5.5 * DEG - 1e-6);
          expect(pitch).toBeLessThanOrEqual(6.5 * DEG + 1e-6);
          expect(Math.abs(yaw)).toBeLessThanOrEqual(6.5 * DEG + 1e-6);
          expect(Math.abs(roll)).toBeLessThanOrEqual(3.5 * DEG + 1e-6);
        }
      }
    }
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
    expect(range(1, 3, 'open')).toBeGreaterThan(0.25);
    expect(range(4, 6, 'open')).toBeLessThan(0.005);
    expect(range(4, 6, 'smile')).toBeLessThan(0.03);
  });

  it('articulates distinct open vowels, rounded lips, and crisp bilabial closures during speech', () => {
    const stepShape = (viseme: number, energy = 0.68) => {
      const life = new Life();
      life.setState('speaking');
      const f = createFrame();
      f.speaking = true;
      f.energy = energy;
      f.visemes[viseme] = 1;
      for (let i = 0; i < 20; i++) life.frame(f, 1 / 60);
      return { ...life.weights };
    };
    const openA = stepShape(VISEME_INDEX.aa);
    const roundU = stepShape(VISEME_INDEX.U);
    const shutP = stepShape(VISEME_INDEX.PP);

    // Open vowel opens the jaw clearly without hitting splat distortion limits.
    expect(openA.jawOpen!).toBeGreaterThan(0.32);
    expect(openA.jawOpen!).toBeLessThan(0.62);
    // Rounded vowel protrudes lips rather than smiling flat across them.
    expect(roundU.mouthPucker!).toBeGreaterThan(0.45);
    expect(roundU.mouthFunnel!).toBeGreaterThan(0.45);
    // Bilabial closes the jaw and presses/closes the lips cleanly.
    expect(shutP.jawOpen!).toBeLessThan(0.08);
    expect(shutP.mouthClose!).toBeGreaterThan(0.20);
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
