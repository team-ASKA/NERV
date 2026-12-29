/**
 * How a voice sounds, apart from the words: how high, how lively, how strong.
 *
 * It takes the same 32 ms frames as the speech detector and runs beside it, on
 * the student's own device. What comes out is a handful of numbers. They say
 * nothing about mood by themselves: shared/mood.ts compares them with how this
 * person usually sounds.
 */

import type { Tone } from '../../shared/mood';

const RATE = 16_000;
const FRAME = 512;
/** Pitch is looked for at half the sample rate, from 70 to 500 Hz. */
const SHORT = 16;
const LONG = 114;
const WINDOW = 384;
/** Two repeats of a voice are at least this much alike. Breath and hiss are not. */
const VOICED = 0.55;
/** An octave too low fits nearly as well as the right one, so the shorter period wins unless it is clearly worse. */
const AS_GOOD = 0.9;
/** Semitones from the middle. Beyond that it was half or double the pitch, taken by mistake. */
const SLIP = 9.5;
/** Decibels below the loudest moment. */
const QUIET = 28;
const FRAME_MS = 32;
/** Milliseconds of voice. With less, one odd frame would decide. */
const LEAST = 350;

/** Semitones above 55 Hz. */
const semitones = (hz: number) => 12 * Math.log2(hz / 55);
const db = (power: number) => 10 * Math.log10(power + 1e-10);

/** One pair of filters that split the sound at 1 kHz. A voice that makes an effort has more above it. */
class Split {
  private readonly b: number;
  private readonly a1: number;
  private readonly a2: number;
  private readonly bh: number;
  private x1 = 0;
  private x2 = 0;
  private l1 = 0;
  private l2 = 0;
  private h1 = 0;
  private h2 = 0;
  constructor(at = 1_000) {
    const w = Math.tan((Math.PI * at) / RATE);
    const n = 1 / (1 + Math.SQRT2 * w + w * w);
    this.b = w * w * n;
    this.bh = n;
    this.a1 = 2 * (w * w - 1) * n;
    this.a2 = (1 - Math.SQRT2 * w + w * w) * n;
  }
  /** The power below and above. */
  run(x: Float32Array): [number, number] {
    let low = 0;
    let high = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i]!;
      const l = this.b * (v + 2 * this.x1 + this.x2) - this.a1 * this.l1 - this.a2 * this.l2;
      const h = this.bh * (v - 2 * this.x1 + this.x2) - this.a1 * this.h1 - this.a2 * this.h2;
      this.x2 = this.x1;
      this.x1 = v;
      this.l2 = this.l1;
      this.l1 = l;
      this.h2 = this.h1;
      this.h1 = h;
      low += l * l;
      high += h * h;
    }
    return [low / x.length, high / x.length];
  }
}

/** The pitch of 64 ms of sound at 8 kHz, and how voice-like it is, 0 to 1. */
export function pitchOf(x: Float32Array): { hz: number; clear: number } {
  let e0 = 1e-9;
  for (let i = 0; i < WINDOW; i++) e0 += x[i]! * x[i]!;
  const like = new Float32Array(LONG + 2);
  let ek = 1e-9;
  for (let i = SHORT - 1; i < SHORT - 1 + WINDOW; i++) ek += x[i]! * x[i]!;
  let best = 0;
  for (let k = SHORT - 1; k <= LONG + 1; k++) {
    let sum = 0;
    for (let i = 0; i < WINDOW; i++) sum += x[i]! * x[i + k]!;
    like[k] = sum / Math.sqrt(e0 * ek);
    ek += x[k + WINDOW]! * x[k + WINDOW]! - x[k]! * x[k]!;
    if (k >= SHORT && k <= LONG && like[k]! > best) best = like[k]!;
  }
  for (let k = SHORT; k <= LONG; k++) {
    const c = like[k]!;
    if (c < best * AS_GOOD || c < like[k - 1]! || c < like[k + 1]!) continue;
    const l = like[k - 1]!;
    const r = like[k + 1]!;
    const bend = l - 2 * c + r;
    return { hz: RATE / 2 / (k + (bend ? (0.5 * (l - r)) / bend : 0)), clear: Math.min(1, Math.max(0, c)) };
  }
  return { hz: 0, clear: 0 };
}

const middleOf = (v: readonly number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]!;

/** Collects speech until there is enough of it to say something. */
export class ToneReader {
  /** The last 64 ms at 8 kHz. */
  private readonly half = new Float32Array(FRAME);
  private readonly split = new Split();
  private last = 0;
  private pitch: number[] = [];
  private loud: number[] = [];
  private tilt: number[] = [];

  /** Every frame goes in, so that the filters never jump. Only those with `speech` count. */
  add(x: Float32Array, speech: boolean): void {
    const { half } = this;
    half.copyWithin(0, FRAME / 2);
    for (let i = 0; i < FRAME / 2; i++) {
      const a = i ? x[2 * i - 1]! : this.last;
      half[FRAME / 2 + i] = (a + 2 * x[2 * i]! + x[2 * i + 1]!) / 4;
    }
    this.last = x[FRAME - 1]!;
    const [low, high] = this.split.run(x);
    if (!speech) return;
    const p = pitchOf(half);
    if (p.clear < VOICED) return;
    this.pitch.push(semitones(p.hz));
    this.loud.push(db(low + high));
    this.tilt.push(db(high) - db(low));
  }

  /** Milliseconds of voice since the last `take`. */
  get ms(): number {
    return this.pitch.length * FRAME_MS;
  }

  /** Forget what was collected. */
  clear(): void {
    this.pitch = [];
    this.loud = [];
    this.tilt = [];
  }

  /** What was collected, and a fresh start. Null when it was too little to say anything: then it stays. */
  take(): Tone | null {
    const { pitch, loud, tilt } = this;
    if (this.ms < LEAST) return null;
    this.clear();
    const middle = middleOf(pitch);
    const own = pitch.filter((p) => Math.abs(p - middle) < SLIP);
    const mean = own.reduce((s, p) => s + p, 0) / own.length;
    // Quiet ends of words say more about the room than about the voice.
    const floor = Math.max(...loud) - QUIET;
    const full = tilt.filter((_, i) => loud[i]! > floor);
    return {
      ms: pitch.length * FRAME_MS,
      pitch: mean,
      moves: Math.sqrt(own.reduce((s, p) => s + (p - mean) ** 2, 0) / own.length),
      tilt: full.reduce((s, t) => s + t, 0) / full.length,
    };
  }
}
