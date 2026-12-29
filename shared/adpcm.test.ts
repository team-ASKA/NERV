import { describe, expect, it } from 'vitest';
import { AdpcmEncoder, adpcmSamples, decodeAdpcm } from './adpcm';

const speechLike = (n: number, rate: number) =>
  Int16Array.from({ length: n }, (_, i) => {
    const t = i / rate;
    const envelope = 0.3 + 0.7 * Math.abs(Math.sin(2 * Math.PI * 3 * t));
    return Math.round(9_000 * envelope * (Math.sin(2 * Math.PI * 180 * t) + 0.4 * Math.sin(2 * Math.PI * 720 * t) + 0.15 * Math.sin(2 * Math.PI * 2_100 * t)));
  });

describe('adpcm', () => {
  it('keeps speech intelligible across packets of any size', () => {
    const pcm = speechLike(24_000, 24_000);
    const enc = new AdpcmEncoder();
    const back: number[] = [];
    let bytes = 0;
    for (let at = 0, size = 641; at < pcm.length; at += size) {
      const p = enc.encode(pcm.subarray(at, at + size));
      bytes += p.length;
      expect(adpcmSamples(p)).toBe(Math.min(size, pcm.length - at));
      back.push(...decodeAdpcm(p)!);
    }
    expect(back).toHaveLength(pcm.length);
    let signal = 0;
    let noise = 0;
    pcm.forEach((v, i) => {
      signal += v * v;
      noise += (v - back[i]!) ** 2;
    });
    expect(10 * Math.log10(signal / noise)).toBeGreaterThan(25);
    expect(bytes).toBeLessThan((pcm.length * 2) / 3.8);
  });
  it('refuses what is not a packet', () => {
    expect(decodeAdpcm(new Uint8Array(3))).toBeNull();
    expect(decodeAdpcm(new Uint8Array([0, 0, 200, 0, 1]))).toBeNull();
    expect(decodeAdpcm(new Uint8Array([0, 0, 10, 1]))).toBeNull();
    expect(decodeAdpcm(new Uint8Array([0, 0, 10, 0]))).toHaveLength(0);
  });
});
