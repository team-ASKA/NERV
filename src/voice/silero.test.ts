import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decodeAdpcm } from '../../shared/adpcm';
import { FRAME, SpeechDetector, unpackHalf } from './silero';
import fixture from './silero.fixture.json';

const weights = readFileSync(new URL('./silero-v5.f16.bin', import.meta.url));
const detector = () => new SpeechDetector(unpackHalf(weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.length) as ArrayBuffer));
const sound = Float32Array.from(decodeAdpcm(Buffer.from(fixture.packet, 'base64'))!, (v) => v / 32768);

it('hears what the original network hears', () => {
  const d = detector();
  const run = () => fixture.expected.map((_, i) => d.next(sound.subarray(i * FRAME, (i + 1) * FRAME)));
  const first = run();
  first.forEach((p, i) => expect(Math.abs(p - fixture.expected[i]!), `frame ${i}`).toBeLessThan(0.002));
  // Both speech and silence are in there, or this would prove nothing.
  expect(first.filter((p) => p > 0.9).length).toBeGreaterThan(8);
  expect(first.filter((p) => p < 0.1).length).toBeGreaterThan(8);
  // After a reset nothing of the first recording is left.
  d.reset();
  expect(run()).toEqual(first);
});

it('refuses a damaged file', () => {
  expect(() => new SpeechDetector(new Float32Array(1000))).toThrow(/damaged/);
});
