/// <reference lib="webworker" />
/**
 * On-device speech-to-text: Whisper running in this worker via
 * transformers.js (ONNX Runtime Web — WebGPU when available, WASM otherwise).
 *
 * Loaded from a CDN at runtime (like the VAD model) so the app ships without
 * the dependency and a load failure can never break the page. Audio never
 * leaves the machine on this path.
 */

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/+esm';

type Transcriber = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text?: string } | Array<{ text?: string }>>;

let pipePromise: Promise<Transcriber> | null = null;

async function load(model: string): Promise<Transcriber> {
  if (!pipePromise) {
    pipePromise = (async () => {
      const lib = (await import(/* @vite-ignore */ TRANSFORMERS_URL)) as {
        pipeline: (task: string, model: string, opts: Record<string, unknown>) => Promise<Transcriber>;
        env: { allowLocalModels: boolean };
      };
      lib.env.allowLocalModels = false;
      const nav = self.navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
      let device: 'webgpu' | 'wasm' = 'wasm';
      try {
        if (nav.gpu && (await nav.gpu.requestAdapter())) device = 'webgpu';
      } catch {
        device = 'wasm';
      }
      const progress = (p: { status?: string; progress?: number; file?: string }) => {
        if (p.status === 'progress' && typeof p.progress === 'number') {
          self.postMessage({ type: 'progress', progress: p.progress, file: p.file });
        }
      };
      try {
        return await lib.pipeline('automatic-speech-recognition', model, {
          device,
          dtype: device === 'webgpu' ? 'fp32' : 'q8',
          progress_callback: progress,
        });
      } catch (err) {
        if (device !== 'webgpu') throw err;
        // Some GPUs advertise WebGPU but fail on the model; WASM always works.
        return lib.pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8', progress_callback: progress });
      }
    })();
    pipePromise.catch(() => {
      pipePromise = null;
    });
  }
  return pipePromise;
}

self.onmessage = async (event: MessageEvent) => {
  const msg = event.data as { type: string; id?: number; audio?: Float32Array; model: string };
  try {
    const transcriber = await load(msg.model);
    if (msg.type === 'warm') {
      self.postMessage({ type: 'ready' });
      return;
    }
    if (msg.type === 'transcribe' && msg.audio) {
      const out = await transcriber(msg.audio, { chunk_length_s: 30, stride_length_s: 5 });
      const text = Array.isArray(out) ? out.map((o) => o.text ?? '').join(' ') : (out.text ?? '');
      self.postMessage({ type: 'result', id: msg.id, text: text.trim() });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: (err as Error)?.message ?? 'Local transcription failed.' });
  }
};
