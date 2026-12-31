/**
 * The living faces at the table: three-dimensional heads (Gaussian splats),
 * drawn on the student's own device by avatarz (vendor/avatarz).
 *
 * avatarz has one head listen to one sound. Here up to three people share one
 * voice line, so this file runs avatarz's parts itself: one look at the sound,
 * and only the head of whoever is speaking gets lips from it.
 *
 * The interview never waits for any of this. A head that does not load, or a
 * device that is too slow, leaves the photograph.
 */

import * as splats from '@myned-ai/gsplat-flame-avatar-renderer';
import type { Panelist } from '../../shared/panel';
import workletUrl from '../../vendor/avatarz/assets/headaudio/headworklet.min.mjs?url&no-inline';
import modelUrl from '../../vendor/avatarz/assets/headaudio/model-en-mixed.bin?url';
import { FormantExtractor } from '../../vendor/avatarz/src/extract/formant';
import { HeadAudioExtractor } from '../../vendor/avatarz/src/extract/headaudio';
import { ProsodyMeter } from '../../vendor/avatarz/src/extract/prosody';
import { SplatRenderer } from '../../vendor/avatarz/src/render/splat';
import { createTap, type Tap } from '../../vendor/avatarz/src/tap';
import { createFrame, type Extractor } from '../../vendor/avatarz/src/types';
import type { Sound } from '../voice/sound';
import { expressionFor, headOf, postureOf, type Moment } from './face';
import { Pace } from './pace';

// Left out of the library's types. Without it every step of loading is written to the console.
(splats as unknown as { configureForProduction?: () => void }).configureForProduction?.();

/** The two small files that read lips off a sound. */
export function fetchLips(): void {
  for (const url of [workletUrl, modelUrl]) void fetch(url).then((r) => r.blob()).catch(() => undefined);
}

/** A little under a 60th and a 20th of a second, so that a screen's own rhythm never skips one too many. */
const LIVELY_MS = 14;
const STILL_MS = 46;

interface Seat {
  head: SplatRenderer;
  /** What the head is drawn in. It moves from the shelf to the table and back. */
  box: HTMLElement;
  seated: boolean;
  /** Milliseconds from one picture of this head to the next. Fast screens ask for 144 a second, which nobody sees. */
  gap: number;
  drawn: number;
}

export class Stage {
  private readonly seats = new Map<Panelist, Seat>();
  private readonly tables = new Map<Panelist, HTMLElement>();
  private readonly waiting: Panelist[] = [];
  private readonly shelf = document.createElement('div');
  private moment: Moment = { floor: 'nobody', by: 'hr', mood: null };
  private sound: Sound | null = null;
  private tap: Tap | null = null;
  private lips: Extractor | null = null;
  private readonly prosody = new ProsodyMeter();
  private readonly pace = new Pace();
  private readonly silent = createFrame();
  private work: Promise<void> | null = null;
  private talking = false;
  private raf = 0;
  private last = 0;
  private closed = false;

  /** `changed` hears whose living face is there. None at all once this device has turned out to be too slow. */
  constructor(private readonly changed: (alive: ReadonlySet<Panelist>) => void) {
    // On the page, because a head that is not cannot be drawn, but out of sight.
    this.shelf.setAttribute('aria-hidden', 'true');
    this.shelf.style.cssText = 'position:fixed;left:-2000px;top:0;width:480px;height:480px;visibility:hidden;pointer-events:none';
    document.body.appendChild(this.shelf);
    this.raf = requestAnimationFrame(this.frame);
  }

  // Getting ready -------------------------------------------------------------

  /**
   * Makes these heads, in this order. Each one stops the page for up to a second,
   * so it is done before anybody speaks, and not while they do.
   */
  prepare(people: readonly Panelist[]): void {
    for (const who of people) if (!this.seats.has(who) && !this.waiting.includes(who)) this.waiting.push(who);
    this.carryOn();
  }

  private carryOn(): void {
    if (this.work || this.talking || this.closed || !this.waiting.length) return;
    this.work = (async () => {
      // One after another: the library sets up its drawing in a way that two at once would disturb.
      while (this.waiting.length && !this.talking && !this.closed) await this.make(this.waiting.shift()!);
      this.work = null;
    })();
  }

  /** Resolves when every head is made, or after this long. */
  async ready(ms: number): Promise<void> {
    if (this.work) await Promise.race([this.work, new Promise((r) => setTimeout(r, ms))]);
  }

  /** An interview is going on: no more heads are begun until it is over. */
  busy(on: boolean): void {
    this.talking = on;
    this.pace.reset();
    this.carryOn();
  }

  private async make(who: Panelist): Promise<void> {
    const touch = matchMedia('(pointer: coarse)').matches;
    const head = new SplatRenderer({ pixelRatioCap: touch ? 1.25 : 1.5, finish: !touch });
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;inset:0';
    const canvas = document.createElement('canvas');
    box.appendChild(canvas);
    this.shelf.appendChild(box);
    try {
      head.mount(canvas);
      await head.setAvatar(headOf(who));
      // Its first pictures are the slow ones. They are drawn here, on the shelf.
      await new Promise((r) => setTimeout(r, 300));
      if (this.closed) throw new Error('The page was left.');
      const seat: Seat = { head, box, seated: false, gap: LIVELY_MS, drawn: 0 };
      this.seats.set(who, seat);
      head.setSkip(() => {
        const now = performance.now();
        if (!seat.seated || now - seat.drawn < seat.gap) return true;
        seat.drawn = now;
        return false;
      });
      this.place(who);
      this.arrange();
      this.changed(new Set(this.seats.keys()));
    } catch (err) {
      if (!this.closed) console.warn(`${who} stays a photograph:`, err);
      head.dispose();
      box.remove();
    }
  }

  /** Where this person sits, or null when the table is taken away. */
  seat(who: Panelist, at: HTMLElement | null): void {
    if (at) this.tables.set(who, at);
    else this.tables.delete(who);
    this.place(who);
  }

  private place(who: Panelist): void {
    const seat = this.seats.get(who);
    if (!seat || this.closed) return;
    const at = this.tables.get(who);
    seat.seated = at !== undefined;
    (at ?? this.shelf).appendChild(seat.box);
  }

  /** From now on lips follow this voice. */
  async hear(sound: Sound): Promise<void> {
    if (this.sound || this.closed) return;
    this.sound = sound;
    const { ctx: context, voice: source } = sound;
    try {
      let lips: Extractor = new HeadAudioExtractor({ workletUrl, modelUrl });
      await lips.start(source, context).catch(async () => {
        lips = new FormantExtractor();
        await lips.start(source, context);
      });
      if (this.closed) return lips.stop();
      this.lips = lips;
      this.prosody.start(source, context);
      // The voice waits until the lips have been worked out: about an eighth of a second.
      const lag = Math.max(0.1, lips.latencyMs / 1000);
      this.tap = createTap({ context, source, audibleDelay: lag });
      sound.held = lag * 1000;
    } catch {
      // The voice goes on as it was, and the faces keep their mouths shut.
    }
  }

  // The talk ------------------------------------------------------------------

  show(moment: Moment): void {
    // Cut off mid-word (barge-in): the mouth closes at once. On natural turn end, let the delayed audio tail finish cleanly.
    if (this.moment.floor === 'them' && moment.floor === 'you' && moment.talking) this.lips?.reset();
    this.moment = moment;
    this.arrange();
  }

  private arrange(): void {
    const crowd = this.tables.size > 1;
    const activeListening = this.moment.floor === 'you' && Boolean(this.moment.talking);
    for (const [who, seat] of this.seats) {
      seat.head.setState(postureOf(who, this.moment));
      seat.head.life.setListeningActive(activeListening);
      // Nobody watches the ones who sit still. That leaves the device its strength for the one who speaks.
      seat.gap = crowd && who !== this.moment.by ? STILL_MS : LIVELY_MS;
    }
  }

  private readonly frame = (now: number): void => {
    if (this.closed) return;
    this.raf = requestAnimationFrame(this.frame);
    const gap = this.last ? now - this.last : 16;
    this.last = now;
    const dt = Math.min(0.1, Math.max(0.001, gap / 1000));
    const said = this.lips?.read() ?? this.silent;
    const tone = this.lips ? this.prosody.update(now, dt) : {};
    let drawing = false;
    for (const [who, { head, seated }] of this.seats) {
      if (!seated) continue;
      drawing = true;
      const speaking = this.moment.floor === 'them' && who === this.moment.by;
      head.setEmotionMix(expressionFor(who, this.moment, speaking ? tone : {}));
      head.frame(speaking ? said : this.silent, dt);
    }
    if (!drawing || !this.talking) return;
    const step = this.pace.tick(gap);
    if (step === 'less') for (const { head } of this.seats.values()) head.setDetail(1);
    else if (step === 'stop') {
      this.close();
      this.changed(new Set());
    }
  };

  close(): void {
    if (this.closed) return;
    this.closed = true;
    cancelAnimationFrame(this.raf);
    this.lips?.stop();
    this.prosody.stop();
    if (this.tap) {
      this.tap.dispose();
      if (this.sound) this.sound.held = 0;
    }
    for (const { head, box } of this.seats.values()) {
      head.dispose();
      box.remove();
    }
    this.seats.clear();
    this.shelf.remove();
  }
}
