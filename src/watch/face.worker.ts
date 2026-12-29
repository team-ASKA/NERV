/**
 * Looks for faces, on a thread of its own, so that neither the voice nor the
 * page ever waits for it. A picture comes in and a few numbers go out. The
 * picture is forgotten with the next one, and nothing here can reach the network.
 */

import { unpackHalf } from '../voice/silero';
import { FaceFinder, type Face } from './yunet';

export type ToFinder = { t: 'open'; weights: ArrayBuffer } | { t: 'look'; pixels: ArrayBuffer; width: number; height: number };
export type FromFinder =
  | { t: 'ready' }
  /** `print` is the same number for two pictures only when they are the same to the last pixel. */
  | { t: 'seen'; faces: Face[]; dark: boolean; print: number; took: number };

/** Anything surer than this comes out. What counts as a face is for the watcher to say. */
const LEAST = 0.45;
/** Below this brightness, of 255, the network begins to miss people who are there. */
const BLACK = 28;
const BRIGHT = 200;

let finder: FaceFinder | null = null;
const post = self.postMessage as unknown as (m: FromFinder) => void;

/** Mostly black, or somebody in front of a bright window, who is only a shadow. */
function tooDark(px: Uint8ClampedArray): boolean {
  let black = 0;
  let bright = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 16, n++) {
    const light = 0.3 * px[i]! + 0.59 * px[i + 1]! + 0.11 * px[i + 2]!;
    if (light < BLACK) black += 1;
    else if (light > BRIGHT) bright += 1;
  }
  return black > n * 0.5 || (black > n * 0.15 && bright > n * 0.3);
}

function printOf(pixels: ArrayBuffer): number {
  let h = 0x811c9dc5;
  for (const v of new Uint32Array(pixels)) h = Math.imul(h ^ v, 0x01000193);
  return h >>> 0;
}

self.onmessage = (e: MessageEvent<ToFinder>) => {
  const m = e.data;
  if (m.t === 'open') {
    const f = new FaceFinder(unpackHalf(m.weights));
    // A few turns on nothing, so the first real picture meets code that is already fast.
    for (let i = 0; i < 4; i++) f.find(new Uint8ClampedArray(128 * 96 * 4), 128, 96);
    finder = f;
    return post({ t: 'ready' });
  }
  if (!finder) return;
  const began = performance.now();
  const px = new Uint8ClampedArray(m.pixels);
  const faces = finder.find(px, m.width, m.height, LEAST);
  post({ t: 'seen', faces, dark: tooDark(px), print: printOf(m.pixels), took: performance.now() - began });
};
