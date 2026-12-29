/**
 * Reads expressions off a face, on a thread of its own, so that neither the
 * voice nor the page ever waits for it. A small picture comes in and ten
 * numbers go out: how much of a smile, of a frown and so on. The picture is
 * forgotten with the next one.
 *
 * The library doing this (MediaPipe) would send Google a note about its use
 * every minute. Nothing leaves this thread except requests for our own files:
 * see `fetch` below, and this file's own policy in server/lib/headers.ts.
 */

import { FaceLandmarker } from '@mediapipe/tasks-vision';
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url&no-inline';
import binaryUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import { FACE_PARTS, type FacePart } from '../../shared/mood';
import modelUrl from './face_landmarker.task?url';

export type ToExpressions = { t: 'open' } | { t: 'look'; picture: ImageData };
export type FromExpressions =
  | { t: 'ready' }
  | { t: 'failed'; why: string }
  /** In the order of FACE_PARTS. Null when there was no face. */
  | { t: 'seen'; parts: number[] | null; took: number };

/** Which of the library's 52 figures make up each of ours. More than one: their average. */
const FROM: Record<FacePart, readonly string[]> = {
  smile: ['mouthSmileLeft', 'mouthSmileRight'],
  stretch: ['mouthStretchLeft', 'mouthStretchRight'],
  press: ['mouthPressLeft', 'mouthPressRight'],
  frown: ['mouthFrownLeft', 'mouthFrownRight'],
  worry: ['browInnerUp'],
  brows: ['browOuterUpLeft', 'browOuterUpRight'],
  lowered: ['browDownLeft', 'browDownRight'],
  squint: ['eyeSquintLeft', 'eyeSquintRight'],
  wide: ['eyeWideLeft', 'eyeWideRight'],
  chin: ['mouthShrugLower'],
};

const post = self.postMessage as unknown as (m: FromExpressions) => void;
const ours = self.location.origin;
const plainFetch = self.fetch.bind(self);
self.fetch = (what, how) => {
  const to = new URL(what instanceof Request ? what.url : String(what), self.location.href);
  return to.origin === ours ? plainFetch(what, how) : Promise.reject(new TypeError('Nothing leaves this device.'));
};

let faces: FaceLandmarker | null = null;

async function open(): Promise<void> {
  const made = await FaceLandmarker.createFromOptions(
    { wasmLoaderPath: new URL(loaderUrl, self.location.href).href, wasmBinaryPath: new URL(binaryUrl, self.location.href).href },
    { baseOptions: { modelAssetPath: new URL(modelUrl, self.location.href).href, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true },
  );
  // Once on nothing, so that the first real picture meets code that is already loaded.
  made.detect(new ImageData(64, 64));
  faces = made;
}

self.onmessage = (e: MessageEvent<ToExpressions>) => {
  const m = e.data;
  if (m.t === 'open') {
    void open().then(() => post({ t: 'ready' }), (err: unknown) => post({ t: 'failed', why: err instanceof Error ? err.message : String(err) }));
    return;
  }
  if (!faces) return;
  const began = performance.now();
  const found = faces.detect(m.picture).faceBlendshapes[0]?.categories;
  const by = new Map(found?.map((c) => [c.categoryName, c.score]));
  const parts = found ? FACE_PARTS.map((p) => FROM[p].reduce((s, name) => s + (by.get(name) ?? 0), 0) / FROM[p].length) : null;
  post({ t: 'seen', parts, took: performance.now() - began });
};
