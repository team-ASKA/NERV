/**
 * Client for the on-device Whisper worker (`localStt.worker.ts`).
 *
 * Used when the server has no speech-to-text provider configured. The model
 * (~40–80 MB, cached by the browser after the first load) is fetched during
 * warm-up — while the candidate reads the round intro — so the first answer
 * does not wait on a download.
 */

import { logger } from './logger';

const MODEL = (import.meta.env.VITE_LOCAL_STT_MODEL as string | undefined) || 'Xenova/whisper-base.en';
const TARGET_RATE = 16_000;

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(pct: number) => void>();

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./localStt.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent) => {
    const msg = e.data as { type: string; id?: number; text?: string; message?: string; progress?: number };
    if (msg.type === 'progress' && typeof msg.progress === 'number') {
      for (const l of progressListeners) l(msg.progress);
      return;
    }
    if (msg.id === undefined) return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.type === 'result') p.resolve(msg.text ?? '');
    else p.reject(new Error(msg.message ?? 'Local transcription failed.'));
  };
  worker.onerror = (e) => {
    logger.warn('[localStt] worker error', e.message);
  };
  return worker;
}

function send(type: 'warm' | 'transcribe', audio?: Float32Array): Promise<string> {
  const w = ensureWorker();
  const id = nextId++;
  return new Promise<string>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    if (type === 'warm') {
      // Warm replies with `ready` (no id); resolve on the first message for it.
      const onReady = (e: MessageEvent) => {
        const msg = e.data as { type: string; message?: string; id?: number };
        if (msg.type === 'ready') {
          w.removeEventListener('message', onReady);
          pending.delete(id);
          resolve('');
        } else if (msg.type === 'error' && msg.id === undefined) {
          w.removeEventListener('message', onReady);
          pending.delete(id);
          reject(new Error(msg.message ?? 'Model failed to load.'));
        }
      };
      w.addEventListener('message', onReady);
      w.postMessage({ type, model: MODEL });
    } else {
      w.postMessage({ type, id, audio, model: MODEL }, audio ? [audio.buffer] : []);
    }
  });
}

/** Start downloading/compiling the model. Safe to call repeatedly. */
export function warmLocalStt(): Promise<void> {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('Workers unavailable'));
  if (!ready) {
    ready = send('warm').then(() => undefined);
    ready.catch((err) => {
      logger.warn('[localStt] model load failed', (err as Error)?.message);
      ready = null;
    });
  }
  return ready;
}

export function onLocalSttProgress(listener: (pct: number) => void): () => void {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}

function resample(input: Float32Array, fromRate: number): Float32Array {
  if (fromRate === TARGET_RATE) return input;
  const ratio = fromRate / TARGET_RATE;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const t = pos - i0;
    out[i] = input[i0]! * (1 - t) + input[i1]! * t;
  }
  return out;
}

async function blobToPcm(blob: Blob): Promise<Float32Array> {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const mono = new Float32Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const data = decoded.getChannelData(c);
      for (let i = 0; i < data.length; i++) mono[i]! += data[i]! / decoded.numberOfChannels;
    }
    return resample(mono, decoded.sampleRate);
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

/** Transcribe on-device. Throws when the model cannot load. */
export async function transcribeLocally(input: Blob | Float32Array, sampleRate = TARGET_RATE): Promise<string> {
  await warmLocalStt();
  const pcm = input instanceof Float32Array ? resample(input, sampleRate) : await blobToPcm(input);
  // Copy: the buffer is transferred to the worker.
  return send('transcribe', new Float32Array(pcm));
}
