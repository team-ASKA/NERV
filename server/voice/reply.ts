/**
 * Turns the interviewer's words into sound while they are still being written.
 *
 * It can start before the student has definitely finished: everything it makes
 * is held back until release(), and cancel() throws it away. Sentences are
 * spoken in order, each as soon as it is complete.
 */

import type { FastifyBaseLogger } from 'fastify';
import type { Outcome, Piece } from '../learning/turns.js';
import type { Payer } from '../lib/usage.js';
import { AdpcmEncoder } from '../../shared/adpcm.js';
import type { Manner } from '../../shared/mood.js';
import type { Panelist } from '../../shared/panel.js';
import { Packer, withoutLead, type Clips } from './clips.js';
import { SPEAK_RATE, type Speech } from './speech.js';

/** `by` comes before the first words and the first sound of somebody else at the table. */
export type Bit = { text: string; ask?: true } | { packet: Uint8Array } | { voiceless: string; pace?: number; by?: Panelist } | { by: Panelist; opens?: true };
export type Words = (signal: AbortSignal) => AsyncGenerator<Piece, Outcome>;

/** Between the remark on the last answer and the next question. */
const BREATH_MS = 550;
const silence = (ms: number): Uint8Array[] => Array.from({ length: Math.round(ms / 50) }, () => new AdpcmEncoder().encode(new Int16Array(SPEAK_RATE / 20)));

/** A sentence that is certainly complete: its full stop is followed by a space. */
const SENTENCE = /^[\s\S]*?[.!?]["')]?(?=\s)/;

export class Reply {
  /** Milliseconds from the start to the first words, and from those to the first sound. */
  readonly timing: { think?: number; speak?: number } = {};
  sounding = false;
  /** Whose sound is being made. */
  private voice: Panelist | null = null;
  /** Null when cancelled. */
  readonly finished: Promise<Outcome | null>;
  private held: Bit[] = [];
  private out: ((b: Bit) => void) | null = null;
  private readonly abort = new AbortController();
  private readonly began = performance.now();

  constructor(
    words: Words,
    /** `manner`: how to say what is made now. Recordings always sound the same. */
    private readonly o: { speech: Speech; clips: Clips; payer: Payer | null; log: FastifyBaseLogger; manner?: Manner | null },
  ) {
    this.finished = this.run(words);
    // Whoever waits for it sees the failure; a cancelled one has nobody waiting.
    this.finished.catch(() => undefined);
  }

  release(out: (b: Bit) => void): void {
    this.out = out;
    for (const b of this.held.splice(0)) out(b);
  }

  cancel(): void {
    this.abort.abort();
    this.held = [];
    this.out = () => undefined;
  }

  private emit(b: Bit): void {
    if (this.abort.signal.aborted) return;
    if (this.out) this.out(b);
    else this.held.push(b);
  }

  private async run(words: Words): Promise<Outcome | null> {
    const signal = this.abort.signal;
    const lines: Piece[] = [];
    let wake: () => void = () => undefined;
    let closed = false;
    const talk = (async () => {
      for (;;) {
        const l = lines.shift();
        if (l) await this.speak(l);
        else if (closed) return;
        else await new Promise<void>((r) => (wake = r));
      }
    })();
    let who: Panelist = 'hr';
    const add = (raw: string, fixed: boolean, opens = false) => {
      const text = raw.trim();
      if (!text) return;
      lines.push({ text, fixed, by: who, ...(opens ? { opens } : {}) });
      wake();
    };
    let outcome: Outcome;
    let open = '';
    try {
      const gen = words(signal);
      for (;;) {
        const r = await gen.next();
        if (r.done) {
          outcome = r.value;
          break;
        }
        this.timing.think ??= Math.round(performance.now() - this.began);
        if ((r.value.by ?? 'hr') !== who) {
          add(open, false);
          open = '';
          who = r.value.by ?? 'hr';
        }
        this.emit({ text: r.value.text, ...(r.value.ask ? { ask: true } : {}) });
        if (r.value.fixed || r.value.opens) {
          add(open, false);
          open = '';
          add(r.value.text, r.value.fixed, r.value.opens);
          continue;
        }
        open += r.value.text;
        for (let m = SENTENCE.exec(open); m; m = SENTENCE.exec(open)) {
          add(m[0], false);
          open = open.slice(m[0].length);
        }
      }
      add(open, false);
    } catch (err) {
      if (signal.aborted) return null;
      throw err;
    } finally {
      closed = true;
      wake();
    }
    await talk;
    return signal.aborted ? null : outcome;
  }

  private async speak(l: Piece): Promise<void> {
    const signal = this.abort.signal;
    if (signal.aborted) return;
    const by = l.by ?? 'hr';
    if (l.opens && this.sounding) for (const packet of silence(BREATH_MS)) this.emit({ packet });
    if (by !== this.voice || l.opens) {
      this.voice = by;
      this.emit({ by, ...(l.opens ? { opens: true } : {}) });
    }
    let any = false;
    try {
      for await (const made of l.fixed ? this.o.clips.play(l.text, { payer: this.o.payer, signal, by }) : this.live(l.text, by)) {
        if (signal.aborted) return;
        // Someone is waiting for the first sound, so it begins at once. Later sentences keep their natural gap.
        const packet = this.sounding ? made : withoutLead(made);
        if (!packet) continue;
        if (!this.sounding) this.timing.speak = Math.round(performance.now() - this.began - (this.timing.think ?? 0));
        any = true;
        this.sounding = true;
        this.emit({ packet });
      }
    } catch (err) {
      if (!signal.aborted) this.o.log.warn({ err }, 'a sentence could not be spoken');
    }
    // The browser has a voice of its own, for when ours is out of reach.
    if (!any) this.emit({ voiceless: l.text, ...(this.o.manner && !l.fixed ? { pace: this.o.manner.pace } : {}), ...(by === 'hr' ? {} : { by }) });
  }

  private async *live(text: string, by: Panelist): AsyncGenerator<Uint8Array, void> {
    const packer = new Packer(SPEAK_RATE / 10);
    for await (const pcm of this.o.speech.say(text, { signal: this.abort.signal, payer: this.o.payer, manner: this.o.manner, by })) yield* packer.push(pcm);
    yield* packer.end();
  }
}
