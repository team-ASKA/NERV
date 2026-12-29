import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { unpackHalf } from '../voice/silero';
import { FaceFinder } from './yunet';
import fixture from './yunet.fixture.json';

const raw = readFileSync(new URL('./yunet.f16.bin', import.meta.url));
const finder = new FaceFinder(unpackHalf(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer));
const [W, H] = [256, 192];
const face = Buffer.from(fixture.face, 'base64');

/** A webcam picture with the small grey face in some places, every `step`th pixel of it. */
function picture(places: number[][]): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4).fill(90);
  for (const [x0, y0, step] of places as Array<[number, number, number]>) {
    for (let y = 0; y < fixture.size; y += step) {
      for (let x = 0; x < fixture.size; x += step) px.fill(face[y * fixture.size + x]!, ((y0 + y / step) * W + x0 + x / step) * 4, ((y0 + y / step) * W + x0 + x / step) * 4 + 3);
    }
  }
  return px;
}

it('sees what the original network sees', () => {
  for (const { places, faces } of fixture.frames) {
    const found = finder.find(picture(places), W, H, 0.5).map((f) => [f.score, f.x, f.y, f.w, f.h, ...f.points]);
    expect(found.length).toBe(faces.length);
    found.forEach((f, i) => f.forEach((v, k) => expect(Math.abs(v - faces[i]![k]!), `face ${i}, number ${k}`).toBeLessThan(k ? 0.1 : 0.005)));
  }
  // One, two and none: otherwise this would prove little.
  expect(fixture.frames.map((f) => f.faces.length)).toEqual([1, 2, 0]);
});

it('refuses a damaged file and a picture of the wrong size', () => {
  expect(() => new FaceFinder(new Float32Array(1000))).toThrow(/damaged/);
  expect(() => finder.find(new Uint8ClampedArray(250 * 192 * 4), 250, 192)).toThrow(/size/);
});
