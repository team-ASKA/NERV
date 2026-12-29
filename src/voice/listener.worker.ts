/**
 * The listener, on a thread of its own so a busy page never delays it.
 *
 * What leaves is already the student's speech and nothing else: a start,
 * compressed packets, a stop. Until someone speaks, no sound goes anywhere.
 */

import { AdpcmEncoder } from '../../shared/adpcm';
import type { Tone } from '../../shared/mood';
import { FRAME_MS, SpeechGate } from './gate';
import { FRAME, SpeechDetector, unpackHalf } from './silero';
import { ToneReader } from './tone';

export type ToListener =
  | { t: 'open'; weights: ArrayBuffer }
  | { t: 'frame'; samples: Float32Array }
  /** The interviewer is talking. */
  | { t: 'strict'; on: boolean }
  | { t: 'mute'; on: boolean };

export type FromListener =
  | { t: 'ready' }
  | { t: 'start' }
  | { t: 'sound'; packet: Uint8Array }
  /** How the voice sounded since the last of these. Always before the `stop` it belongs to. */
  | { t: 'tone'; tone: Tone }
  | { t: 'stop'; silence: number }
  /** How loud it is, 0 to 1, and whether it sounds like speech. About 16 times a second. */
  | { t: 'level'; loud: number; speech: boolean };

/** The first sound of a word is quieter than the detector needs: keep a third of a second from before. */
const BEFORE = Math.round(320 / FRAME_MS);
/** Milliseconds of voice between two reports of how it sounds, while they go on speaking. */
const TONE_MS = 1_200;

let detector: SpeechDetector | null = null;
const gate = new SpeechGate();
const encoder = new AdpcmEncoder();
const tone = new ToneReader();
const before: Int16Array[] = [];
let strict = false;
let muted = false;
let count = 0;
let peak = 0;

/** This thread's own way to post. TypeScript only knows the one of a window. */
const post = self.postMessage as unknown as (m: FromListener, transfer: Transferable[]) => void;
const say = (m: FromListener, transfer: Transferable[] = []) => post(m, transfer);
const send = (pcm: Int16Array) => {
  const packet = encoder.encode(pcm);
  say({ t: 'sound', packet }, [packet.buffer as ArrayBuffer]);
};

const sayTone = () => {
  const t = tone.take();
  if (t) say({ t: 'tone', tone: t });
};

function hear(samples: Float32Array): void {
  if (!detector || muted) return;
  const pcm = new Int16Array(FRAME);
  let sum = 0;
  for (let i = 0; i < FRAME; i++) {
    const v = samples[i]!;
    sum += v * v;
    pcm[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32767);
  }
  const loud = Math.sqrt(sum / FRAME);
  const likely = detector.next(samples);
  const change = gate.step(likely, loud, strict);
  tone.add(samples, gate.speaking && likely >= 0.35);
  if (change === 'start') {
    say({ t: 'start' });
    for (const b of before.splice(0)) send(b);
  }
  if (gate.speaking || change === 'stop') send(pcm);
  else {
    before.push(pcm);
    if (before.length > BEFORE) before.shift();
  }
  if (change === 'stop' || tone.ms >= TONE_MS) sayTone();
  if (change === 'stop') {
    tone.clear();
    say({ t: 'stop', silence: gate.silence });
  }
  peak = Math.max(peak, loud);
  if (++count % 2 === 0) {
    say({ t: 'level', loud: Math.min(1, peak * 4), speech: gate.speaking });
    peak = 0;
  }
}

self.onmessage = (e: MessageEvent<ToListener>) => {
  const m = e.data;
  if (m.t === 'frame') hear(m.samples);
  else if (m.t === 'strict') strict = m.on;
  else if (m.t === 'mute') {
    muted = m.on;
    if (!m.on) return;
    before.length = 0;
    if (gate.speaking) {
      sayTone();
      say({ t: 'stop', silence: 0 });
    }
    gate.stop();
    tone.clear();
    detector?.reset();
    say({ t: 'level', loud: 0, speech: false });
  } else {
    const d = new SpeechDetector(unpackHalf(m.weights));
    // A few turns on silence, so the first real word meets code that is already fast.
    for (let i = 0; i < 40; i++) d.next(new Float32Array(FRAME));
    d.reset();
    detector = d;
    say({ t: 'ready' });
  }
};
