import { describe, expect, it } from 'vitest';
import { ToneReader, pitchOf } from './tone';

const RATE = 16_000;
const FRAME = 512;
interface Sound {
  /** The pitch at a moment, in Hz. */
  hz: (t: number) => number;
  /** How quickly the overtones fall away: 1 is a bright voice, 3 a dull one. */
  fall?: number;
  loud?: (t: number) => number;
  hiss?: number;
}
/** Something like a held vowel: a tone with its overtones. The same every time. */
function sound(seconds: number, { hz, fall = 1.5, loud = () => 0.2, hiss = 0.001 }: Sound): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let phase = 0;
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * hz(t)) / RATE;
    let v = 0;
    for (let k = 1; k * hz(t) < 5_000; k++) v += Math.sin(k * phase) / k ** fall;
    seed = (seed * 16_807) % 2_147_483_647;
    out[i] = loud(t) * v + hiss * ((seed / 1_073_741_824) - 1);
  }
  return out;
}
function read(x: Float32Array, speech: (n: number) => boolean = () => true): ToneReader {
  const r = new ToneReader();
  for (let n = 0; (n + 1) * FRAME <= x.length; n++) r.add(x.subarray(n * FRAME, (n + 1) * FRAME), speech(n));
  return r;
}
const semitones = (hz: number) => 12 * Math.log2(hz / 55);

describe('the pitch of a voice', () => {
  it('is found from a deep voice to a high one, without mistaking it for its octave', () => {
    for (const hz of [80, 98, 125, 170, 220, 310, 420]) {
      const t = read(sound(1.5, { hz: () => hz })).take()!;
      expect(Math.abs(t.pitch - semitones(hz))).toBeLessThan(0.35);
      expect(t.moves).toBeLessThan(0.35);
    }
  });

  it('is not found in silence or in hiss', () => {
    expect(pitchOf(new Float32Array(FRAME)).clear).toBeLessThan(0.1);
    expect(read(sound(2, { hz: () => 150, loud: () => 0, hiss: 0.2 })).take()).toBeNull();
    expect(read(new Float32Array(RATE)).take()).toBeNull();
  });
});

describe('how a voice sounds', () => {
  it('moves more when somebody speaks with life', () => {
    const swing = (by: number) => read(sound(3, { hz: (t) => 160 * 2 ** ((by * Math.sin(2 * Math.PI * 0.8 * t)) / 12) })).take()!;
    const flat = swing(0.5);
    const lively = swing(4);
    expect(flat.moves).toBeLessThan(0.7);
    // The standard deviation of a sine is its height divided by the root of two.
    expect(lively.moves).toBeGreaterThan(2.3);
    expect(lively.moves).toBeLessThan(3.3);
    expect(Math.abs(lively.pitch - flat.pitch)).toBeLessThan(0.5);
  });

  it('is brighter when somebody makes an effort, however far away the microphone is', () => {
    const dull = read(sound(2, { hz: () => 160, fall: 2.4 })).take()!;
    const bright = read(sound(2, { hz: () => 160, fall: 1.1 })).take()!;
    expect(bright.tilt - dull.tilt).toBeGreaterThan(6);
    const far = read(sound(2, { hz: () => 160, fall: 1.1, loud: () => 0.02, hiss: 0.0001 })).take()!;
    expect(Math.abs(far.tilt - bright.tilt)).toBeLessThan(0.5);
  });

  it('counts only what the speech detector takes for speech', () => {
    // A high hum in the pauses, as from a fan or another person.
    const x = sound(4, { hz: (t) => (t < 2 ? 130 : 380) });
    const t = read(x, (n) => n * FRAME < 2 * RATE).take()!;
    expect(Math.abs(t.pitch - semitones(130))).toBeLessThan(0.4);
    expect(t.ms).toBeLessThanOrEqual(2_000 + 32);
    expect(t.ms).toBeGreaterThan(1_700);
  });
});

it('says nothing on too little, keeps it for later, and starts afresh after each take', () => {
  const r = read(sound(0.25, { hz: () => 200 }));
  expect(r.ms).toBeGreaterThan(0);
  expect(r.take()).toBeNull();
  const more = sound(0.4, { hz: () => 200 });
  for (let n = 0; (n + 1) * FRAME <= more.length; n++) r.add(more.subarray(n * FRAME, (n + 1) * FRAME), true);
  expect(r.take()!.ms).toBeGreaterThan(400);
  expect(r.ms).toBe(0);
  expect(r.take()).toBeNull();
  for (let n = 0; (n + 1) * FRAME <= more.length; n++) r.add(more.subarray(n * FRAME, (n + 1) * FRAME), true);
  r.clear();
  expect(r.ms).toBe(0);
});
