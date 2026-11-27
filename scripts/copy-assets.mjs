/**
 * Copy the on-device ML runtime assets into public/ so they are served from
 * this app's own origin — no CDN at interview time:
 *
 *   public/vad/          Silero VAD worklet + models, ONNX Runtime Web WASM
 *   public/mediapipe/    MediaPipe Tasks Vision WASM
 *   public/models/       FaceLandmarker model (downloaded once, then cached)
 *
 * Idempotent; runs before `dev` and `build`. Generated files are gitignored.
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const pub = join(root, 'public');

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  if (existsSync(to) && statSync(to).size === statSync(from).size) return false;
  copyFileSync(from, to);
  return true;
}

let copied = 0;
const vadDist = join(nm, '@ricky0123', 'vad-web', 'dist');
for (const f of ['vad.worklet.bundle.min.js', 'silero_vad_legacy.onnx', 'silero_vad_v5.onnx']) {
  if (copy(join(vadDist, f), join(pub, 'vad', f))) copied++;
}
const ortDist = join(nm, 'onnxruntime-web', 'dist');
for (const f of readdirSync(ortDist)) {
  if (/^ort-wasm.*\.(wasm|mjs)$/.test(f) && copy(join(ortDist, f), join(pub, 'vad', f))) copied++;
}
const mpWasm = join(nm, '@mediapipe', 'tasks-vision', 'wasm');
for (const f of readdirSync(mpWasm)) {
  if (copy(join(mpWasm, f), join(pub, 'mediapipe', 'wasm', f))) copied++;
}

const MODEL = join(pub, 'models', 'face_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
if (!existsSync(MODEL)) {
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mkdirSync(dirname(MODEL), { recursive: true });
    writeFileSync(MODEL, Buffer.from(await res.arrayBuffer()));
    copied++;
  } catch (err) {
    console.warn(`[assets] could not download the face model (${err.message}); expression analysis will be unavailable until it is.`);
  }
}

console.log(`[assets] on-device ML assets ready${copied ? ` (${copied} updated)` : ''}.`);
