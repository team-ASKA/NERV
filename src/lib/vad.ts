/**
 * Voice Activity Detection wrapper around @ricky0123/vad-web (Silero VAD).
 *
 * The library + its ONNX model/wasm are loaded lazily from a CDN at runtime so
 * the app builds and ships without an extra npm install, and so a failure to
 * load never breaks the page. When VAD is unavailable (offline, CDN blocked,
 * API drift), `createVad` resolves to a stub with `available: false` and the
 * caller falls back to manual push-to-talk. It never throws.
 */

import { logger } from './logger';

// Served from /vad/ (copied out of node_modules by scripts/copy-assets.mjs),
// so the detector works offline and can never drift from the ONNX runtime it
// was built against — a CDN-resolved runtime of a different version fails to
// link its WASM.
const VAD_ASSET_BASE = '/vad/';
const ORT_WASM_BASE = '/vad/';

export interface VadOptions {
  /** Fired when the model first detects speech (used for barge-in). */
  onSpeechStart?: () => void;
  /** Fired with the full utterance PCM (Float32, 16 kHz mono) at end of speech. */
  onSpeechEnd?: (audio: Float32Array) => void;
  /** Fired when a detected segment was too short to be real speech. */
  onMisfire?: () => void;
  /** 0..1, higher = stricter about what counts as speech. */
  positiveSpeechThreshold?: number;
  /** Minimum frames of speech before a segment is emitted. */
  minSpeechFrames?: number;
  /** Trailing silence frames before speech is considered ended. */
  redemptionFrames?: number;
}

export interface VadHandle {
  /** True only when the real detector loaded and the mic is usable. */
  readonly available: boolean;
  /**
   * True when the mic stream is running with acoustic echo cancellation, which
   * is what makes barge-in safe: without it the detector hears the
   * interviewer's own voice through the speakers and cuts her off mid-question.
   */
  readonly echoCancelled: boolean;
  /** Begin listening (resumes the audio graph). */
  start(): void;
  /** Stop listening without tearing down the model. */
  pause(): void;
  /** Fully release the mic + audio worklet. */
  destroy(): void;
}

const STUB: VadHandle = {
  available: false,
  echoCancelled: false,
  start() {},
  pause() {},
  destroy() {},
};

interface MicVadInstance {
  start(): unknown;
  pause(): unknown;
  destroy(): unknown;
  /** Present in vad-web ≥0.0.18; used to confirm AEC is actually on. */
  stream?: MediaStream;
}

interface MicVadStatic {
  new: (opts: Record<string, unknown>) => Promise<MicVadInstance>;
}

/** Whether the browser applied echo cancellation to the track we are reading. */
function hasEchoCancellation(instance: MicVadInstance): boolean {
  try {
    const track = instance.stream?.getAudioTracks?.()[0];
    if (!track) return false;
    // `getSettings` reports what the browser actually did, not what we asked
    // for — Firefox and Safari honour the constraint inconsistently.
    const settings = track.getSettings?.() as { echoCancellation?: boolean } | undefined;
    return settings?.echoCancellation === true;
  } catch {
    return false;
  }
}

/**
 * Create a running VAD instance. On any failure returns {@link STUB} so callers
 * can degrade gracefully instead of handling exceptions.
 */
export async function createVad(opts: VadOptions): Promise<VadHandle> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.mediaDevices) {
    return STUB;
  }

  try {
    const mod = (await import('@ricky0123/vad-web')) as unknown as Record<string, unknown>;
    const MicVAD = mod.MicVAD as MicVadStatic | undefined;
    if (!MicVAD || typeof MicVAD.new !== 'function') {
      logger.warn('[vad] MicVAD not found in module — falling back to manual mode');
      return STUB;
    }

    // Frame counts below are in the legacy model's 96 ms frames.
    const FRAME_MS = 96;
    let micStream: MediaStream | null = null;
    const constraints: MediaTrackConstraints = {
      channelCount: 1,
      // Without these the detector hears our own TTS coming back through the
      // speakers, which makes barge-in impossible.
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    // Open the mic now so echo cancellation can be confirmed before the
    // session decides whether barge-in is safe.
    micStream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
    const instance = await MicVAD.new({
      model: 'legacy',
      positiveSpeechThreshold: opts.positiveSpeechThreshold ?? 0.82,
      negativeSpeechThreshold: (opts.positiveSpeechThreshold ?? 0.82) - 0.35,
      minSpeechMs: (opts.minSpeechFrames ?? 4) * FRAME_MS,
      redemptionMs: (opts.redemptionFrames ?? 12) * FRAME_MS,
      preSpeechPadMs: 2 * FRAME_MS,
      // The caller decides when listening begins.
      startOnLoad: false,
      baseAssetPath: VAD_ASSET_BASE,
      onnxWASMBasePath: ORT_WASM_BASE,
      getStream: async () => {
        // The first start reuses the stream opened below; later ones reopen.
        if (micStream && micStream.getAudioTracks().some((t) => t.readyState === 'live')) return micStream;
        micStream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
        return micStream;
      },
      resumeStream: async () => {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
        return micStream;
      },
      onSpeechStart: () => opts.onSpeechStart?.(),
      onSpeechEnd: (audio: Float32Array) => opts.onSpeechEnd?.(audio),
      onVADMisfire: () => opts.onMisfire?.(),
    });
    instance.stream = micStream ?? undefined;

    const echoCancelled = hasEchoCancellation(instance);
    if (!echoCancelled) {
      logger.info('[vad] no echo cancellation on the mic — barge-in disabled');
    }

    let destroyed = false;
    return {
      available: true,
      echoCancelled,
      start() {
        if (!destroyed) void Promise.resolve(instance.start()).catch(() => undefined);
      },
      pause() {
        if (!destroyed) void Promise.resolve(instance.pause()).catch(() => undefined);
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        try {
          void Promise.resolve(instance.destroy()).catch(() => undefined);
        } catch {
          /* already gone */
        }
      },
    };
  } catch (err) {
    logger.warn('[vad] failed to initialise, using manual mode:', (err as Error)?.message);
    return STUB;
  }
}
