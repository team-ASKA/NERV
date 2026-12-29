/** The audio thread's code, run by hand block by block. */

import { beforeAll, describe, expect, it } from 'vitest';

interface Port {
  onmessage: ((e: { data: unknown }) => void) | null;
  postMessage(m: unknown): void;
  sent: Array<Record<string, unknown>>;
}
interface Processor {
  port: Port;
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
const RATE = 48_000;
let Resampler: new (from: number, to: number) => { run(i: Float32Array, o: Float32Array): number; room(n: number): number };
let Mouth: new () => Processor;
let Ears: new () => Processor;
beforeAll(async () => {
  Object.assign(globalThis, {
    sampleRate: RATE,
    AudioWorkletProcessor: class {
      port: Port = {
        onmessage: null,
        sent: [],
        postMessage(m) {
          this.sent.push(m as Record<string, unknown>);
        },
      };
    },
  });
  ({ Resampler, Mouth, Ears } = (await import('./audio.worklet.js')) as never);
});

const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate) * 0.5);
const strength = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
function convert(x: Float32Array, from: number, to: number): Float32Array {
  const r = new Resampler(from, to);
  const out: number[] = [];
  const block = new Float32Array(r.room(128));
  for (let i = 0; i + 128 <= x.length; i += 128) out.push(...block.subarray(0, r.run(x.subarray(i, i + 128), block)));
  return Float32Array.from(out);
}

describe('changing the sample rate', () => {
  it.each([[48_000, 16_000], [44_100, 16_000], [24_000, 48_000], [24_000, 44_100], [16_000, 16_000]])('from %i to %i keeps a voice as it is', (from, to) => {
    const out = convert(tone(1_000, from, 1), from, to);
    expect(Math.abs(out.length - to)).toBeLessThan(to / 80);
    const ideal = tone(1_000, to, 1);
    // The same tone, at the same moment.
    let worst = 0;
    for (let i = 400; i < out.length - 400; i++) worst = Math.max(worst, Math.abs(out[i]! - ideal[i]!));
    expect(worst).toBeLessThan(0.02);
  });
  it('removes what the lower rate cannot carry, instead of folding it back', () => {
    expect(strength(convert(tone(11_000, 48_000, 1), 48_000, 16_000).subarray(400))).toBeLessThan(0.002);
  });
});

describe('the microphone', () => {
  it('hands on frames of 512 samples at 16 kHz, and silence when it is taken away', () => {
    const ears = new Ears();
    const x = tone(500, RATE, 1);
    for (let i = 0; i + 128 <= x.length; i += 128) expect(ears.process([[x.subarray(i, i + 128)]], [])).toBe(true);
    const frames = ears.port.sent as unknown as Float32Array[];
    expect(frames.length).toBe(31);
    expect(frames.every((f) => f.length === 512)).toBe(true);
    expect(strength(frames[10]!)).toBeCloseTo(0.354, 1);
    for (let i = 0; i < 40; i++) ears.process([[]], []);
    expect(strength(frames[frames.length - 1]!)).toBeLessThan(0.01);
    ears.port.onmessage!({ data: { close: true } });
    expect(ears.process([[]], [])).toBe(false);
  });
});

/** The interviewer's voice, played by hand. */
class Player {
  readonly node = new Mouth();
  tell(m: object) {
    this.node.port.onmessage!({ data: m });
  }
  /** Sound at 24 kHz, `ms` long. */
  pcm(id: number, ms: number, level = 8_000) {
    this.tell({ t: 'pcm', id, pcm: new Int16Array((24_000 * ms) / 1000).fill(level) });
  }
  run(ms: number): Float32Array {
    const out: Float32Array[] = [];
    for (let i = 0; i < Math.round((RATE * ms) / 1000 / 128); i++) {
      const b = new Float32Array(128);
      this.node.process([], [[b]]);
      out.push(b);
    }
    return Float32Array.from(out.flatMap((b) => [...b]));
  }
  get said() {
    return this.node.port.sent.map((m) => `${m.t} ${m.id}`);
  }
}
const loud = (x: Float32Array) => x.filter((v) => v > 0.2).length / RATE;

describe('the voice', () => {
  it('plays utterances in order and says when each began and ended', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1 });
    p.pcm(1, 100);
    p.pcm(1, 100);
    p.tell({ t: 'end', id: 1 });
    p.tell({ t: 'begin', id: 2 });
    p.pcm(2, 100);
    expect(loud(p.run(100))).toBeCloseTo(0.1, 1);
    expect(p.said).toEqual(['first 1']);
    p.run(120);
    expect(p.said).toEqual(['first 1', 'played 1', 'first 2']);
    p.run(120);
    p.tell({ t: 'end', id: 2 });
    p.run(10);
    expect(p.said[p.said.length - 1]).toBe('played 2');
  });

  it('waits for a little to collect after running dry', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1 });
    p.pcm(1, 50);
    p.run(100);
    expect(p.said).toEqual(['first 1', 'dry 1']);
    p.pcm(1, 60);
    expect(loud(p.run(40))).toBe(0);
    p.pcm(1, 80);
    expect(loud(p.run(40))).toBeGreaterThan(0.03);
  });

  it('stops within a few milliseconds when held, and begins again from the start', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1 });
    p.pcm(1, 1_000);
    p.tell({ t: 'end', id: 1 });
    p.run(400);
    p.tell({ t: 'hold', id: 1 });
    const fading = p.run(40);
    expect(loud(fading)).toBeLessThan(0.006);
    // It dies away: no step larger than a normal one.
    for (let i = 1; i < fading.length; i++) expect(Math.abs(fading[i]! - fading[i - 1]!)).toBeLessThan(0.02);
    expect(loud(p.run(300))).toBe(0);
    p.tell({ t: 'resume', id: 1 });
    // All of it, not only what was left.
    expect(loud(p.run(1_100))).toBeGreaterThan(0.97);
    expect(p.said).toEqual(['first 1', 'played 1']);
  });

  it('makes no sound for one that is held from the beginning, or that was dropped', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1, held: true });
    p.pcm(1, 300);
    expect(strength(p.run(100))).toBe(0);
    expect(p.said).toEqual([]);
    p.tell({ t: 'resume', id: 1 });
    p.run(100);
    expect(p.said).toEqual(['first 1']);
    p.tell({ t: 'drop', id: 1 });
    p.pcm(1, 300);
    expect(loud(p.run(300))).toBeLessThan(0.002);
    p.tell({ t: 'begin', id: 2 });
    p.pcm(2, 100);
    expect(loud(p.run(100))).toBeGreaterThan(0.09);
  });

  it('says when somebody else begins to speak, at that moment and once', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1 });
    p.pcm(1, 200);
    p.tell({ t: 'mark', id: 1, key: 1 });
    p.pcm(1, 200);
    p.tell({ t: 'end', id: 1 });
    p.run(150);
    expect(p.said).toEqual(['first 1']);
    p.run(100);
    expect(p.said).toEqual(['first 1', 'mark 1']);
    expect(p.node.port.sent[1]).toEqual({ t: 'mark', id: 1, key: 1 });
    // No gap where the voice changes.
    expect(loud(p.run(200))).toBeGreaterThan(0.13);
    expect(p.said).toEqual(['first 1', 'mark 1', 'played 1']);
  });

  it('does not say so while it is held, and says so again after beginning again', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1 });
    p.pcm(1, 100);
    p.tell({ t: 'mark', id: 1, key: 1 });
    p.pcm(1, 300);
    p.tell({ t: 'end', id: 1 });
    p.run(150);
    p.tell({ t: 'hold', id: 1 });
    p.run(200);
    expect(p.said).toEqual(['first 1', 'mark 1']);
    p.tell({ t: 'resume', id: 1 });
    p.run(500);
    // The first speaker is heard again, so the change is told again.
    expect(p.said).toEqual(['first 1', 'mark 1', 'mark 1', 'played 1']);
  });

  it('pauses for words the browser reads aloud', () => {
    const p = new Player();
    p.tell({ t: 'begin', id: 1 });
    p.pcm(1, 50);
    p.tell({ t: 'aloud', id: 1, key: 7 });
    p.pcm(1, 100);
    p.tell({ t: 'end', id: 1 });
    p.run(200);
    expect(p.node.port.sent[p.node.port.sent.length - 1]).toEqual({ t: 'aloud', id: 1, key: 7 });
    expect(loud(p.run(100))).toBe(0);
    p.tell({ t: 'said', id: 1, key: 7 });
    expect(loud(p.run(150))).toBeGreaterThan(0.09);
    expect(p.said[p.said.length - 1]).toBe('played 1');
  });
});
