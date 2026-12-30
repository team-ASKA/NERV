/**
 * Speech out by Amazon Polly and speech in by Amazon Transcribe, which writes
 * along while somebody is still speaking. If a transcription breaks off, the
 * same sound is sent once more from the beginning.
 *
 * A service that refuses or does not answer is left alone for a while, so that
 * it costs one sentence and not every sentence. Without a voice the browser
 * reads the words out itself.
 *
 * Audio out is 24 kHz, audio in is 16 kHz; both 16 bit mono.
 */

import type { FastifyBaseLogger } from 'fastify';
import { awsIn, meaning, NOT_ADMITTED, type Aws } from '../ai/aws.js';
import { Breaker } from '../ai/breaker.js';
import type { Gate } from '../ai/gate.js';
import type { AiConfig, Provider, Voice } from '../config.js';
import type { Tell } from '../lib/problems.js';
import { OVERRUN, SPENT, type Payer, type Usage } from '../lib/usage.js';
import type { Manner } from '../../shared/mood.js';
import { PANEL, type Panelist } from '../../shared/panel.js';
import { asWritten } from '../../shared/terms.js';
import { Faster } from './resample.js';

export const SPEAK_RATE = 24_000;
export const HEAR_RATE = 16_000;
/** Half a second. Transcribe takes at most 32 kB at once. */
const FRAME_BYTES = 16_000;
/** Less than 0.3 seconds is a click, not a word. */
const CLICK_BYTES = HEAR_RATE * 2 * 0.3;

/** Milliseconds. An object so tests can shorten them. */
export const PATIENCE = {
  /** The first sound of a sentence. It usually takes about 100. */
  firstSound: 1_500,
  /** Between two pieces of the same sentence. It is made faster than it is spoken. */
  nextSound: 3_000,
  /** The final words, after the speaker has stopped. They usually take about 100. */
  lastWords: 2_500,
  /** The same, when the whole answer has to be sent once more. A long one takes longer. */
  again: 6_000,
  /** After the account was refused, until it is asked again. */
  account: 60_000,
  /** After failing twice in a row, until it is asked again. */
  service: 10_000,
  /** After it would not speak in another manner, until that is tried again. */
  manner: 120_000,
  /** After a panel member's own voice was refused, until it is tried again. */
  person: 600_000,
};
/** Where problems are listed for the administrator: the first need a person, the second usually pass. */
const ACCOUNT = 'Voice account';
const PLACE = 'Voice';

export interface SayOptions {
  signal?: AbortSignal;
  payer?: Payer | null;
  /** Quicker or slower, livelier or calmer than usual. */
  manner?: Manner | null;
  /** Whose voice. Aria's when nothing is said. */
  by?: Panelist;
}

export interface HearOptions {
  onPartial?: (text: string) => void;
  payer?: Payer | null;
}

/** One stretch of speech being transcribed while it is spoken. */
export interface Hearing {
  push(pcm: Buffer): void;
  /** The words, once the speaker has paused. Rejects when they could not be understood by any service. */
  end(): Promise<string>;
  /** Forget it: it was noise, or the person left. */
  drop(): void;
}

export interface Speech {
  readonly ready: boolean;
  /** Changes whenever recordings of this person would sound different, so old ones are not reused. */
  voiceId(by?: Panelist): string;
  /** Audio as it is made, 16 bit PCM. */
  say(text: string, o?: SayOptions): AsyncGenerator<Buffer, void>;
  hear(o: HearOptions): Hearing;
  /** Gets ready ahead of need. */
  warm(): Promise<void>;
  /** Forget earlier failures: somebody may have put them right. */
  askAgain(): void;
  close(): void;
}

const REFUSED = 403;
const FULL = 429;

export class SpeechError extends Error {
  /** It is about the account, and the message says what to do. */
  readonly refused: boolean;
  /** Too much at once: it works again in a moment. */
  readonly full: boolean;
  constructor(message: string, status = 0) {
    super(status === REFUSED ? NOT_ADMITTED : message);
    this.refused = status === REFUSED;
    this.full = status === FULL;
  }
}
/** What went wrong, in our own terms. */
function speechError(err: unknown): SpeechError {
  if (err instanceof SpeechError) return err;
  const what = meaning(err);
  return new SpeechError((err as Error)?.message || 'speech failed', what === 'refused' ? REFUSED : what === 'full' ? FULL : 0);
}

const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The words, and how fast. Polly cannot sound livelier or calmer, so of a manner only the pace is heard. */
function ssml(text: string, manner: Manner | null): string {
  const pace = Math.round((manner?.pace ?? 1) * 100);
  return `<speak>${pace === 100 ? escaped(text) : `<prosody rate="${pace}%">${escaped(text)}</prosody>`}</speak>`;
}
const nameOf = (v: Voice) => `${v.name}:${v.engine}`;

/** Sound that is still coming in, for whoever sends it on. */
class Inflow {
  private readonly kept: Buffer[] = [];
  private over = false;
  private wake: () => void = () => undefined;
  bytes = 0;
  push(b: Buffer): void {
    if (this.over) return;
    this.kept.push(b);
    this.bytes += b.length;
    this.wake();
  }
  end(): void {
    this.over = true;
    this.wake();
  }
  get ended(): boolean {
    return this.over;
  }
  /** Everything from the beginning, as far as it has come, and then the rest as it comes. */
  async *read(signal: AbortSignal): AsyncGenerator<Buffer, void> {
    const stop = () => this.wake();
    signal.addEventListener('abort', stop, { once: true });
    try {
      for (let i = 0; !signal.aborted; ) {
        const b = this.kept[i];
        if (b) {
          i += 1;
          for (let at = 0; at < b.length; at += FRAME_BYTES) yield b.subarray(at, at + FRAME_BYTES);
        } else if (this.over) return;
        else await new Promise<void>((ok) => (this.wake = ok));
      }
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }
}

const SLOW = 'no sound came in time';

export class AmazonSpeech implements Speech {
  private readonly aws: Aws | null;
  /** The account, and each of its two services. */
  private readonly account = new Breaker({ after: 1, restMs: PATIENCE.account });
  private readonly speaking = new Breaker({ after: 2, restMs: PATIENCE.service });
  private readonly listening = new Breaker({ after: 2, restMs: PATIENCE.service });
  private refusal: SpeechError | null = null;
  /** Rests after it could not speak in another manner. The plain voice goes on. */
  private readonly manners = new Breaker({ after: 1, restMs: PATIENCE.manner });
  /** Voices of the panel that did not work. Until they are tried again, Aria's voice speaks for them. */
  private readonly people = new Map<string, Breaker>();
  constructor(
    private readonly ai: AiConfig, private readonly gate: Gate, private readonly usage: Usage, private readonly log: FastifyBaseLogger, private readonly tell: Tell = () => undefined,
  ) {
    this.aws = ai.awsRegion ? awsIn(ai.awsRegion) : null;
  }

  get ready(): boolean {
    return this.aws !== null;
  }
  voiceId(by?: Panelist): string {
    return `polly/${nameOf(this.voice(by))}/${SPEAK_RATE}`;
  }

  /** The voice this person speaks with at the moment. */
  private voice(by: Panelist | undefined): Voice {
    const own = this.ai.voices[by ?? 'hr'];
    return this.people.get(nameOf(own))?.resting ? this.ai.voices.hr : own;
  }
  /** That voice does not work, although the usual one does. */
  private lost(voice: Voice, by: Panelist | undefined, err: Error): void {
    const id = nameOf(voice);
    let b = this.people.get(id);
    if (!b) this.people.set(id, (b = new Breaker({ after: 2, restMs: PATIENCE.person })));
    if (b.resting) return;
    b.missed();
    // One slow answer is no reason for the captain to sound like somebody else for ten minutes. Anything else is.
    if (err.message !== SLOW) b.missed();
    if (!b.resting) return;
    this.tell(PLACE, `The voice "${id}" for ${by ? PANEL[by].name : 'the panel'} did not work (${err.message}). ${PANEL.hr.name}'s voice is used instead. Choose another one in the settings file: POLLY_VOICE_CAPTAIN or POLLY_VOICE_CHIEF.`);
  }

  async warm(): Promise<void> {
    await this.aws?.warm().catch(() => undefined);
  }
  close(): void {
    // Nothing stays open between two sentences.
  }

  private async enter(service: Provider, waitMs: number): Promise<void> {
    if (!(await this.gate.enter(service, waitMs))) throw new SpeechError(`${service} is at its limit`, FULL);
  }

  // --- when it does not work ---------------------------------------------------

  /** Why not to try at all: it was refused or failed only a moment ago, or enough was spent today. */
  private blocked(service: Breaker): SpeechError | null {
    if (this.usage.over(OVERRUN)) return new SpeechError(SPENT);
    if (this.account.resting) return this.refusal;
    return service.resting ? new SpeechError('left alone for a moment after it failed') : null;
  }

  /** Nothing came of it. A refusal is remembered for the whole account, a failure for that service. */
  private failed(service: Breaker, e: SpeechError): void {
    const out = service === this.speaking;
    if (e.full) {
      this.tell(ACCOUNT, `More ${out ? 'speech (Amazon Polly)' : 'transcription (Amazon Transcribe)'} was needed at the same time than the AWS account allows. Ask for more under Service Quotas in the AWS console. It costs nothing.`);
    } else if (e.refused) {
      if (this.account.resting) return;
      this.refusal = e;
      this.account.missed();
      this.tell(ACCOUNT, `${e.message} Until then the browser reads out what the interviewer says, apart from questions that are already recorded.`);
    } else if (service.missed()) {
      this.tell(PLACE, `Amazon’s ${out ? 'speech' : 'transcription'} failed twice in a row. ${out ? 'For a moment the browser reads out what the interviewer says' : 'Some answers had to be said again'}.`);
    }
  }

  askAgain(): void {
    for (const b of [this.account, this.speaking, this.listening, ...this.people.values()]) b.wake();
  }

  // --- out -------------------------------------------------------------------

  async *say(text: string, o: SayOptions = {}): AsyncGenerator<Buffer, void> {
    if (!this.ready || !text.trim() || o.signal?.aborted) return;
    const no = this.blocked(this.speaking);
    if (no) throw no;
    let counted = false;
    // As soon as it was made, whether or not somebody still wants to hear it.
    const made = () => {
      if (!counted) this.usage.add(o.payer, 'tts_chars', text.length);
      counted = true;
    };
    const usual = this.ai.voices.hr;
    const voice = this.voice(o.by);
    const manner = o.manner && !this.manners.resting ? o.manner : null;
    let first: SpeechError | null = null;
    // The manner is a nicety, and so is a voice of one's own. If either does not work, the same words are said plainly.
    for (const again of [false, true]) {
      let spoke = false;
      try {
        for await (const b of again ? this.sound(ssml(text, null), usual, made, o.signal) : this.sound(ssml(text, manner), voice, made, o.signal)) {
          spoke = true;
          yield b;
        }
        if (o.signal?.aborted) return;
        if (!spoke) throw new SpeechError('no sound came');
        this.speaking.worked();
        if (!first) this.people.get(nameOf(voice))?.worked();
        if (first && !first.full) {
          if (nameOf(voice) !== nameOf(usual)) this.lost(voice, o.by, first);
          else if (manner) this.manners.missed();
        }
        return;
      } catch (err) {
        if (o.signal?.aborted) return;
        const e = speechError(err);
        this.log.warn({ err, spoke }, 'speech failed');
        // Starting again part way would repeat words, and a refusal is the same either way.
        if (again || spoke || e.refused) {
          this.failed(this.speaking, e);
          throw e;
        }
        first = e;
      }
    }
  }

  private async *sound(words: string, voice: Voice, made: () => void, signal?: AbortSignal): AsyncGenerator<Buffer, void> {
    await this.enter('polly', 1_500);
    const stuck = new AbortController();
    const wait = (ms: number) => setTimeout(() => stuck.abort(new SpeechError(SLOW)), ms);
    let limit = wait(PATIENCE.firstSound);
    try {
      const faster = new Faster();
      const sound = await this.aws!.say(words, voice, signal ? AbortSignal.any([stuck.signal, signal]) : stuck.signal);
      made();
      for await (const c of sound) {
        clearTimeout(limit);
        limit = wait(PATIENCE.nextSound);
        const b = faster.push(c as Uint8Array);
        if (b.length) yield b;
      }
      const rest = faster.end();
      if (rest.length) yield rest;
    } catch (err) {
      // It was asked for, and is paid for.
      if (signal?.aborted) made();
      throw stuck.signal.aborted ? stuck.signal.reason : err;
    } finally {
      clearTimeout(limit);
    }
  }

  // --- in --------------------------------------------------------------------

  hear(o: HearOptions): Hearing {
    const inflow = new Inflow();
    const gone = new AbortController();
    const no = this.blocked(this.listening);
    let live: Promise<{ text: string } | { err: SpeechError }> | null = null;
    let began = 0;
    let settled = false;
    /** What was sent to be transcribed costs money, wanted or not. */
    const count = () => {
      if (live && !settled) this.usage.add(o.payer, 'stt_seconds', inflow.bytes / (HEAR_RATE * 2));
      settled = true;
    };
    const listen = (signal: AbortSignal) => this.listen(inflow, o.onPartial, signal).then((text) => ({ text }), (err: unknown) => ({ err: speechError(err) }));

    return {
      push: (pcm) => {
        inflow.push(pcm);
        if (live || no || inflow.ended || inflow.bytes < CLICK_BYTES) return;
        began = performance.now();
        live = listen(gone.signal);
      },
      end: async () => {
        inflow.end();
        count();
        if (inflow.bytes < CLICK_BYTES) return '';
        const seconds = inflow.bytes / (HEAR_RATE * 2);
        if (live) {
          // Sound that came faster than it can be spoken takes a while to be heard.
          const behind = Math.max(0, seconds * 1000 - (performance.now() - began));
          const r = await inTime(live, PATIENCE.lastWords + behind / 2, gone);
          if ('text' in r) {
            this.listening.worked();
            return r.text;
          }
          this.log.warn({ err: r.err }, 'live transcription failed');
          if (r.err.refused) {
            this.failed(this.listening, r.err);
            throw r.err;
          }
        }
        const still = this.account.resting ? this.refusal : this.usage.over(OVERRUN) ? new SpeechError(SPENT) : null;
        if (still) throw still;
        // Once more from the beginning. Saying it all again would take the student longer.
        const stop = new AbortController();
        this.usage.add(o.payer, 'stt_seconds', seconds);
        const r = await inTime(listen(stop.signal), PATIENCE.again + seconds * 400, stop);
        if ('text' in r) {
          this.listening.worked();
          return r.text;
        }
        this.failed(this.listening, r.err);
        throw r.err;
      },
      drop: () => {
        inflow.end();
        count();
        gone.abort(new SpeechError('not wanted any more'));
      },
    };
  }

  private async listen(inflow: Inflow, onPartial: HearOptions['onPartial'], signal: AbortSignal): Promise<string> {
    await this.enter('transcribe', 1_500);
    const done: string[] = [];
    for await (const { text, final } of this.aws!.hear(inflow.read(signal), signal)) {
      if (signal.aborted) break;
      if (final && text) done.push(text);
      const all = asWritten((final ? done : [...done, text]).join(' '));
      if (all) onPartial?.(all);
    }
    signal.throwIfAborted();
    return asWritten(done.join(' '));
  }
}

/** Gives up on it after a while, and stops whatever was still going on. */
async function inTime<T>(work: Promise<T | { err: SpeechError }>, ms: number, stop: AbortController): Promise<T | { err: SpeechError }> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<{ err: SpeechError }>((ok) => {
    timer = setTimeout(() => {
      const err = new SpeechError('the last words took too long');
      ok({ err });
      stop.abort(err);
    }, ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

export function wavHeader(bytes: number, rate: number): Uint8Array<ArrayBuffer> {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + bytes, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(bytes, 40);
  return new Uint8Array(h);
}
