/**
 * Speech out by Sarvam Bulbul (Indian English & Hindi/Hinglish bilingual voices)
 * and speech in by Sarvam Saaras Realtime Streaming (with automatic REST fallback
 * for Hindi, English, and code-mixed Hinglish speech).
 *
 * Audio out is 24 kHz 16-bit mono PCM (`linear16`), audio in is 16 kHz 16-bit mono PCM.
 */

import type { FastifyBaseLogger } from 'fastify';
import { SarvamAIClient, SarvamAIError, type SarvamAI } from 'sarvamai';
import { Breaker } from '../ai/breaker.js';
import type { Gate } from '../ai/gate.js';
import type { AiConfig } from '../config.js';
import type { Tell } from '../lib/problems.js';
import { OVERRUN, SPENT, type Usage } from '../lib/usage.js';
import { PANEL, type Panelist } from '../../shared/panel.js';
import { asWritten } from '../../shared/terms.js';
import { HEAR_RATE, PATIENCE, SPEAK_RATE, SpeechError, wavHeader, type HearOptions, type Hearing, type SayOptions, type Speech } from './speech.js';

/** Less than 0.3 seconds is a click, not a word. */
const CLICK_BYTES = HEAR_RATE * 2 * 0.3;
/** 100 ms of 16 kHz 16-bit mono PCM per realtime audio_input frame. */
const REALTIME_FRAME_BYTES = 3_200;
/** Sarvam TTS stream supports up to 3,500 chars; keep chunks well below the ceiling. */
const MAX_TTS_CHARS = 2_400;
/** First audio chunk timeout for Sarvam streaming TTS (higher than Polly for cross-region calls). */
const SARVAM_FIRST_SOUND_MS = 3_500;
const ACCOUNT = 'Voice account';
const PLACE = 'Voice';
const SLOW = 'no sound came in time';

/** Maritime interview vocabulary to bias Saaras v4 recognition toward domain terms. */
export const MARITIME_KEYTERMS: readonly string[] = [
  'SOLAS', 'MARPOL', 'STCW', 'ISM', 'ISPS', 'IMU-CET', 'DNS', 'GME',
  'Plimsoll', 'draught', 'buoyancy', 'Archimedes', 'metacentric', 'freeboard',
  'bulkhead', 'ballast', 'bilge', 'starboard', 'man overboard', 'enclosed space',
  'watchkeeping', 'chief engineer', 'master mariner', 'deck cadet', 'engine cadet',
  'Anglo-Eastern', 'Synergy', 'Great Eastern', 'Fleet Management', 'MSC', 'BSM',
  'Scorpio', 'Wilhelmsen', 'centrifugal pump', 'two-stroke', 'four-stroke', 'sounding',
];

const DEVANAGARI = /[\u0900-\u097F]/;

/** Detect whether an utterance should be synthesized in Hindi (`hi-IN`) or Indian English (`en-IN`). */
export function ttsLanguageFor(text: string): 'hi-IN' | 'en-IN' {
  return DEVANAGARI.test(text) ? 'hi-IN' : 'en-IN';
}

/** Split long text into natural sentence-sized chunks under Sarvam's stream limit. */
function chunkText(text: string, max = MAX_TTS_CHARS): string[] {
  const clean = text.trim();
  if (clean.length <= max) return clean ? [clean] : [];
  const parts = clean.match(/[^.!?।]+(?:[.!?।]+(?=\s|$)|[.!?।]+)?/g) ?? [clean];
  const out: string[] = [];
  let cur = '';
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    if (cur && cur.length + 1 + p.length > max) {
      out.push(cur);
      cur = p;
    } else {
      cur = cur ? `${cur} ${p}` : p;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function clampPace(pace: number | undefined): number {
  if (typeof pace !== 'number' || !Number.isFinite(pace)) return 1.0;
  return Math.min(2.0, Math.max(0.5, Math.round(pace * 100) / 100));
}

function toSpeechError(err: unknown): SpeechError {
  if (err instanceof SpeechError) return err;
  const status = err instanceof SarvamAIError ? err.statusCode : (err as { statusCode?: number; status?: number })?.statusCode ?? (err as { status?: number })?.status;
  if (status === 401 || status === 403 || status === 402) {
    return new SpeechError(`Sarvam AI refused the API key or credits (${status}). Check SARVAM_API_KEY in settings.`, 403);
  }
  if (status === 429) {
    return new SpeechError('Sarvam AI rate limit reached', 429);
  }
  return new SpeechError((err as Error)?.message || 'Sarvam speech failed', 0);
}

/** Strip a 44-byte WAV header if a linear16 stream ever prepends one. */
function stripRiffHeader(buf: Buffer): Buffer {
  if (buf.length >= 44 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') {
    const dataAt = buf.indexOf('data', 12, 'ascii');
    if (dataAt >= 12 && dataAt + 8 <= buf.length) return buf.subarray(dataAt + 8);
    return buf.subarray(44);
  }
  return buf;
}

/** Minimal factory so unit tests can inject a stub Sarvam client without touching the network. */
export type SarvamFactory = (apiKey: string) => SarvamAIClient;

export class SarvamSpeech implements Speech {
  private readonly client: SarvamAIClient | null;
  private readonly account = new Breaker({ after: 1, restMs: PATIENCE.account });
  private readonly speaking = new Breaker({ after: 2, restMs: PATIENCE.service });
  private readonly listening = new Breaker({ after: 2, restMs: PATIENCE.service });
  private readonly people = new Map<string, Breaker>();
  private refusal: SpeechError | null = null;

  constructor(
    private readonly ai: AiConfig,
    private readonly gate: Gate,
    private readonly usage: Usage,
    private readonly log: FastifyBaseLogger,
    private readonly tell: Tell = () => undefined,
    factory: SarvamFactory = (key) => new SarvamAIClient({ apiSubscriptionKey: key }),
  ) {
    this.client = ai.sarvamKey ? factory(ai.sarvamKey) : null;
  }

  get ready(): boolean {
    return this.client !== null;
  }

  voiceId(by?: Panelist): string {
    return `sarvam/${this.ai.sarvamTtsModel}/${this.speaker(by)}/${SPEAK_RATE}`;
  }

  private speaker(by: Panelist | undefined): string {
    const own = this.ai.sarvamVoices[by ?? 'hr'];
    return this.people.get(own)?.resting ? this.ai.sarvamVoices.hr : own;
  }

  private lost(speaker: string, by: Panelist | undefined, err: Error): void {
    let b = this.people.get(speaker);
    if (!b) this.people.set(speaker, (b = new Breaker({ after: 2, restMs: PATIENCE.person })));
    if (b.resting) return;
    b.missed();
    if (err.message !== SLOW) b.missed();
    if (!b.resting) return;
    this.tell(PLACE, `The Sarvam voice "${speaker}" for ${by ? PANEL[by].name : 'the panel'} did not work (${err.message}). ${PANEL.hr.name}'s voice is used instead.`);
  }

  async warm(): Promise<void> {
    // HTTP keep-alive and on-demand WS connections need no eager warmup.
  }

  close(): void {
    // Individual TTS streams and STT sockets close as each utterance ends.
  }

  askAgain(): void {
    for (const b of [this.account, this.speaking, this.listening, ...this.people.values()]) b.wake();
  }

  private async enter(waitMs: number): Promise<void> {
    if (!(await this.gate.enter('sarvam', waitMs))) throw new SpeechError('sarvam is at its limit', 429);
  }

  private blocked(service: Breaker): SpeechError | null {
    if (this.usage.over(OVERRUN)) return new SpeechError(SPENT);
    if (this.account.resting) return this.refusal;
    return service.resting ? new SpeechError('left alone for a moment after it failed') : null;
  }

  private failed(service: Breaker, e: SpeechError): void {
    const out = service === this.speaking;
    if (e.full) {
      this.tell(ACCOUNT, `Sarvam AI ${out ? 'speech' : 'transcription'} hit its rate limit. Requests will resume in a moment.`);
    } else if (e.refused) {
      if (this.account.resting) return;
      this.refusal = e;
      this.account.missed();
      this.tell(ACCOUNT, `${e.message} Until then the browser reads out what the interviewer says, apart from recorded questions.`);
    } else if (service.missed()) {
      this.tell(PLACE, `Sarvam AI ${out ? 'speech' : 'transcription'} failed twice in a row. ${out ? 'For a moment the browser reads out what the interviewer says' : 'Some answers had to be said again'}.`);
    }
  }

  // --- Text-to-Speech (Bulbul Indian bilingual voices, 24 kHz linear16) ------

  async *say(text: string, o: SayOptions = {}): AsyncGenerator<Buffer, void> {
    if (!this.ready || !text.trim() || o.signal?.aborted) return;
    const no = this.blocked(this.speaking);
    if (no) throw no;

    let counted = false;
    const made = () => {
      if (!counted) this.usage.add(o.payer, 'tts_chars', text.length);
      counted = true;
    };

    const usual = this.ai.sarvamVoices.hr;
    const chosen = this.speaker(o.by);
    const pace = clampPace(o.manner?.pace);
    let firstErr: SpeechError | null = null;

    for (const fallback of [false, true]) {
      let spoke = false;
      const speaker = fallback ? usual : chosen;
      const rate = fallback ? 1.0 : pace;
      try {
        for (const piece of chunkText(text)) {
          for await (const pcm of this.streamPiece(piece, speaker, rate, made, o.signal)) {
            spoke = true;
            yield pcm;
          }
        }
        if (o.signal?.aborted) return;
        if (!spoke) throw new SpeechError('no sound came');
        this.speaking.worked();
        if (!firstErr) this.people.get(chosen)?.worked();
        if (firstErr && !firstErr.full && chosen !== usual) this.lost(chosen, o.by, firstErr);
        return;
      } catch (err) {
        if (o.signal?.aborted) return;
        const e = toSpeechError(err);
        this.log.warn({ err, spoke, speaker }, 'sarvam speech failed');
        if (fallback || spoke || e.refused) {
          this.failed(this.speaking, e);
          throw e;
        }
        firstErr = e;
      }
    }
  }

  private async *streamPiece(text: string, speaker: string, pace: number, made: () => void, signal?: AbortSignal): AsyncGenerator<Buffer, void> {
    await this.enter(1_500);
    const stuck = new AbortController();
    const wait = (ms: number) => setTimeout(() => stuck.abort(new SpeechError(SLOW)), ms);
    const firstMs = Math.max(PATIENCE.firstSound, Math.min(SARVAM_FIRST_SOUND_MS, PATIENCE.firstSound * 2.5));
    let limit = wait(firstMs);
    let firstChunk = true;
    let carry: Buffer = Buffer.alloc(0);

    try {
      const response = await this.client!.textToSpeech.convertStream(
        {
          text,
          model: this.ai.sarvamTtsModel as SarvamAI.TextToSpeechModel,
          speaker: speaker as SarvamAI.TextToSpeechSpeaker,
          language_code: ttsLanguageFor(text),
          pace,
          speech_sample_rate: SPEAK_RATE as SarvamAI.SpeechSampleRate,
          output_audio_codec: 'linear16',
          enable_preprocessing: true,
        },
        { abortSignal: signal ? AbortSignal.any([stuck.signal, signal]) : stuck.signal },
      );
      made();
      const body = response.stream();
      if (!body) return;
      const reader = body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(limit);
          limit = wait(PATIENCE.nextSound);
          let buf: Buffer = Buffer.from(value);
          if (firstChunk) {
            firstChunk = false;
            buf = stripRiffHeader(buf);
          }
          if (carry.length) {
            buf = Buffer.concat([carry, buf]);
            carry = Buffer.alloc(0);
          }
          if (buf.length & 1) {
            carry = buf.subarray(buf.length - 1);
            buf = buf.subarray(0, buf.length - 1);
          }
          if (buf.length) yield buf;
        }
      } finally {
        reader.releaseLock();
      }
    } catch (err) {
      if (signal?.aborted) made();
      throw stuck.signal.aborted ? stuck.signal.reason : err;
    } finally {
      clearTimeout(limit);
    }
  }

  // --- Speech-to-Text (Saaras v4 Realtime WS + REST fallback, EN/HI/Hinglish) -

  hear(o: HearOptions): Hearing {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let ended = false;
    let dropped = false;
    let settled = false;
    let began = 0;
    const no = this.blocked(this.listening);

    // Realtime streaming session state
    let rtStarted = false;
    let rtSocket: Awaited<ReturnType<SarvamAIClient['speechToTextRealtimeStreaming']['connect']>> | null = null;
    let rtOpen = false;
    let rtPending: Buffer[] = [];
    let rtEnded = false;
    let rtError: SpeechError | null = null;
    const rtFinals: string[] = [];
    let rtLastPartial = '';
    let rtResolveFinal: ((r: { text: string } | { err: SpeechError }) => void) | null = null;
    let rtPromise: Promise<{ text: string } | { err: SpeechError }> | null = null;

    const count = () => {
      if (rtStarted && !settled && totalBytes >= CLICK_BYTES) {
        this.usage.add(o.payer, 'stt_seconds', totalBytes / (HEAR_RATE * 2));
      }
      settled = true;
    };

    const sendFrames = (buf: Buffer) => {
      if (!rtSocket || !rtOpen || dropped) return;
      for (let i = 0; i < buf.length; i += REALTIME_FRAME_BYTES) {
        rtSocket.sendRealtimeAudioInput({
          event: 'audio_input',
          audio: buf.subarray(i, i + REALTIME_FRAME_BYTES).toString('base64'),
        });
      }
    };

    const finishRt = (result: { text: string } | { err: SpeechError }) => {
      if (rtResolveFinal) {
        const fn = rtResolveFinal;
        rtResolveFinal = null;
        fn(result);
      }
      try {
        rtSocket?.close();
      } catch {
        // Ignore close errors.
      }
      rtSocket = null;
    };

    const startRealtime = () => {
      if (rtStarted || no || !this.client || dropped) return;
      rtStarted = true;
      began = performance.now();
      rtPromise = new Promise<{ text: string } | { err: SpeechError }>((resolve) => {
        rtResolveFinal = resolve;
      });
      void (async () => {
        try {
          await this.enter(1_500);
          if (dropped) return finishRt({ err: new SpeechError('not wanted any more') });
          const model = this.ai.sarvamSttModel as SarvamAI.SpeechToTextRealtimeStreamingModel;
          const socket = await this.client!.speechToTextRealtimeStreaming.connect({
            model,
            language_code: 'auto',
            mode: 'codemix',
            endpointing: 'manual',
            encoding: 'linear16',
            sample_rate: String(HEAR_RATE),
            ...(model === 'saaras:v4' ? { keyterms: JSON.stringify(MARITIME_KEYTERMS) } : {}),
            'Api-Subscription-Key': this.ai.sarvamKey,
            reconnectAttempts: 0,
          });
          rtSocket = socket;
          socket.on('message', (msg) => {
            if (dropped) return;
            if (msg.event === 'transcript.partial') {
              rtLastPartial = msg.text;
              const combined = asWritten([...rtFinals, msg.text].filter(Boolean).join(' '));
              if (combined) o.onPartial?.(combined);
            } else if (msg.event === 'transcript.final') {
              if (msg.text) rtFinals.push(msg.text);
              rtLastPartial = '';
              const combined = asWritten(rtFinals.join(' '));
              if (combined) o.onPartial?.(combined);
              if (rtEnded) finishRt({ text: combined });
            } else if (msg.event === 'error') {
              const code = /auth|forbid|key|credit/i.test(msg.code) ? 403 : /rate|limit|quota/i.test(msg.code) ? 429 : 0;
              rtError = new SpeechError(msg.message || `Sarvam realtime STT error (${msg.code})`, code);
              finishRt({ err: rtError });
            }
          });
          socket.on('error', (err) => {
            rtError = toSpeechError(err);
            finishRt({ err: rtError });
          });
          socket.on('close', () => {
            if (!rtResolveFinal) return;
            if (rtFinals.length) finishRt({ text: asWritten(rtFinals.join(' ')) });
            else finishRt({ err: rtError ?? new SpeechError('Sarvam realtime stream closed early') });
          });
          await socket.waitForOpen();
          if (dropped) return finishRt({ err: new SpeechError('not wanted any more') });
          rtOpen = true;
          socket.sendRealtimeSpeechStart({ event: 'speech_start' });
          for (const queued of rtPending) sendFrames(queued);
          rtPending = [];
          if (rtEnded) socket.sendRealtimeSpeechEnd({ event: 'speech_end' });
        } catch (err) {
          rtError = toSpeechError(err);
          finishRt({ err: rtError });
        }
      })();
    };

    return {
      push: (pcm) => {
        if (ended || dropped || !pcm.length) return;
        chunks.push(pcm);
        totalBytes += pcm.length;
        if (rtOpen) {
          sendFrames(pcm);
        } else {
          rtPending.push(pcm);
          if (!rtStarted && !no && totalBytes >= CLICK_BYTES) startRealtime();
        }
      },
      end: async () => {
        ended = true;
        rtEnded = true;
        count();
        if (totalBytes < CLICK_BYTES) {
          finishRt({ text: '' });
          return '';
        }
        const seconds = totalBytes / (HEAR_RATE * 2);
        if (rtOpen && rtSocket) {
          try {
            rtSocket.sendRealtimeSpeechEnd({ event: 'speech_end' });
          } catch {
            // Fall through to REST retry if send failed.
          }
        }
        if (rtPromise) {
          const behind = Math.max(0, seconds * 1000 - (performance.now() - began));
          const r = await withTimeout(rtPromise, PATIENCE.lastWords + behind / 2, () => {
            finishRt({ err: new SpeechError('the last words took too long') });
          });
          if ('text' in r) {
            this.listening.worked();
            return r.text;
          }
          this.log.warn({ err: r.err }, 'sarvam realtime transcription failed, retrying via REST');
          if (r.err.refused) {
            this.failed(this.listening, r.err);
            throw r.err;
          }
        }

        const still = this.account.resting ? this.refusal : this.usage.over(OVERRUN) ? new SpeechError(SPENT) : null;
        if (still) throw still;
        if (!this.client) throw new SpeechError('Sarvam API key is not configured');

        // Fallback: send full WAV clip to Sarvam REST STT (supports Hindi, English & Hinglish codemix).
        const fullPcm = Buffer.concat(chunks);
        const wav = Buffer.concat([Buffer.from(wavHeader(fullPcm.length, HEAR_RATE)), fullPcm]);
        const stop = new AbortController();
        this.usage.add(o.payer, 'stt_seconds', seconds);
        const restCall = this.transcribeRest(wav, stop.signal).then(
          (text) => ({ text }),
          (err: unknown) => ({ err: toSpeechError(err) }),
        );
        const r = await withTimeout(restCall, PATIENCE.again + seconds * 400, () => {
          stop.abort(new SpeechError('the last words took too long'));
        });
        if ('text' in r) {
          this.listening.worked();
          if (r.text) o.onPartial?.(r.text);
          return r.text;
        }
        if (rtLastPartial) {
          this.log.warn({ err: r.err }, 'sarvam REST fallback failed; using realtime partial');
          return asWritten(rtLastPartial);
        }
        this.failed(this.listening, r.err);
        throw r.err;
      },
      drop: () => {
        dropped = true;
        ended = true;
        count();
        finishRt({ err: new SpeechError('not wanted any more') });
      },
    };
  }

  private async transcribeRest(wav: Buffer, signal: AbortSignal): Promise<string> {
    await this.enter(1_500);
    const model = this.ai.sarvamSttModel as SarvamAI.SpeechToTextModel;
    const res = await this.client!.speechToText.transcribe(
      {
        file: { data: wav, filename: 'speech.wav', contentType: 'audio/wav' },
        model,
        mode: 'codemix',
        language_code: 'unknown',
        ...(model === 'saaras:v4' ? { keyterms: [...MARITIME_KEYTERMS] } : {}),
      },
      { abortSignal: signal },
    );
    signal.throwIfAborted();
    return asWritten((res.transcript ?? '').trim());
  }
}

async function withTimeout<T>(work: Promise<T | { err: SpeechError }>, ms: number, onTimeout: () => void): Promise<T | { err: SpeechError }> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<{ err: SpeechError }>((ok) => {
    timer = setTimeout(() => {
      onTimeout();
      ok({ err: new SpeechError('the last words took too long') });
    }, ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
