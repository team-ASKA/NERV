import { describe, expect, it } from 'vitest';
import { Faster } from './resample.js';

const tone = (hz: number, rate: number, n: number) => {
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(10_000 * Math.sin((2 * Math.PI * hz * i) / rate)), i * 2);
  return b;
};
/** How much of one pitch is in the sound, 1 is all of the tone above. */
const share = (pcm: Buffer, hz: number, rate: number) => {
  let [re, im] = [0, 0];
  const [from, to] = [200, pcm.length / 2 - 200];
  for (let i = from; i < to; i++) {
    const v = pcm.readInt16LE(i * 2) / 10_000;
    re += v * Math.cos((2 * Math.PI * hz * i) / rate);
    im += v * Math.sin((2 * Math.PI * hz * i) / rate);
  }
  return (2 * Math.hypot(re, im)) / (to - from);
};

describe('from 16 to 24 kHz', () => {
  it('keeps a voice as loud as it was and adds nothing above it', () => {
    for (const hz of [150, 1_000, 3_000, 6_000]) {
      const f = new Faster();
      const out = Buffer.concat([f.push(tone(hz, 16_000, 8_000)), f.end()]);
      expect(out.length / 2).toBeGreaterThanOrEqual(12_000);
      expect(out.length / 2).toBeLessThan(12_050);
      expect(share(out, hz, 24_000)).toBeCloseTo(1, 1);
      // Where the ghost of the tone would be.
      if (hz > 4_000) expect(share(out, 16_000 - hz, 24_000)).toBeLessThan(0.01);
    }
  });
  it('is the same however the sound was cut, even in the middle of a sample', () => {
    const whole = tone(700, 16_000, 4_000);
    const one = new Faster();
    const all = Buffer.concat([one.push(whole), one.end()]);
    const two = new Faster();
    const parts: Buffer[] = [];
    for (let i = 0; i < whole.length; i += 333) parts.push(two.push(whole.subarray(i, i + 333)));
    parts.push(two.end());
    expect(Buffer.concat(parts).equals(all)).toBe(true);
  });
});
