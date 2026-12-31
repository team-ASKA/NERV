/**
 * A spoken round. The server runs it; the browser is ears and a mouth.
 *
 * How it stays quick: the student's words are transcribed while they speak. At
 * the first short silence the reply is already being written and spoken, held
 * back, and released once the silence has lasted long enough to be the end of
 * the answer. If the student goes on, that reply is thrown away.
 *
 * How it stays polite: the interviewer is never cut off once properly under
 * way, and whatever the student says meanwhile is kept as the start of their
 * answer. But if the interviewer spoke up too soon, the student simply carries
 * on: the interviewer stops, and the answer continues as if nothing happened.
 */

import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { Model } from '../ai/llm.js';
import { sql, type Db } from '../db/index.js';
import type { Jobs } from '../jobs/queue.js';
import { addSeen, noteAway, saveNotice } from '../learning/fairplay.js';
import { closeInterview, type InterviewRow } from '../learning/interviews.js';
import { loadUsual, saveUsual } from '../learning/mood.js';
import { InterviewClosed, RoundState, respond, reviseAnswer, saveAnswer, saveRound, saveSaid, type Ask, type Half, type Outcome, type Piece } from '../learning/turns.js';
import type { Payer } from '../lib/usage.js';
import { minutesOf } from '../../shared/learning.js';
import type { Panelist } from '../../shared/panel.js';
import { Rhythm, isEcho, isNod, isRepeatRequest, patience, sameAnswer } from '../../shared/listening.js';
import { MoodReader, extraPatience, mannerFor, type Manner, type Stretch } from '../../shared/mood.js';
import { BRIDGES, COMING_BACK, INTRO_BRIDGE, INTRO_PROMPT, type NextMove, type StoredTurn } from '../../shared/plannedTurn.js';
import { CLOSE, YIELD_MS, type FromBrowser, type FromServer, type SayKind } from '../../shared/voice.js';
import { asWritten } from '../../shared/terms.js';
import type { Seen } from '../../shared/watch.js';
import { saveSound } from '../learning/sound.js';
import type { Clips } from './clips.js';
import { Reply, type Words } from './reply.js';
import type { Hearing, Speech } from './speech.js';

/** Where the browser's messages go out. */
export interface Wire {
  send(m: FromServer): void;
  sound(id: number, packet: Uint8Array): void;
  close(code: number, reason: string): void;
}

export interface Deps {
  db: Db;
  model: Model;
  speech: Speech;
  clips: Clips;
  jobs: Pick<Jobs, 'kick'>;
  log: FastifyBaseLogger;
}

const END_ROUND = 'Alright, that wraps up this round. Thank you.';
const END_INTERVIEW = "That's all we have for today. Thank you for coming in, and your report will be ready in a moment.";
const NUDGE = "Take a moment if you need it, then give me your best answer.";
const FILLERS = ['Right.', 'Mm-hm.', 'I see.', 'Okay.'];
/** What anybody at the table may say at any time. */
export const STOCK_LINES = [NUDGE, ...FILLERS];

/** Milliseconds. In one place so tests can shorten the long ones. */
export const TIMES = {
  /** A reply slower than this is covered by a short "Okay." */
  filler: 700,
  nudge: 15_000,
  /** Work on the reply starts this long before the answer is due to be taken: about as long as a reply needs. */
  headStart: 450,
  /** With less time than this left, no new question is asked. */
  lastQuestion: 20_000,
  /** What a planned question takes, with its answer and a follow-up now and then. More is only asked when all of them still fit. */
  perQuestion: 50_000,
  /** The least anyone gets on coming back to a round whose clock has run out. */
  comeback: 30_000,
  /** Once time is up, how long the answer in progress may still run. */
  overtime: 90_000,
  /**
   * A browser that said "speaking" and then sent no sound. Longer than it takes
   * to find out that a connection is dead: that is not the end of an answer.
   */
  silentLine: 15_000,
  longestAnswer: 120_000,
  /** After an interruption that was not their choice, time to pick up the thread. */
  thread: 3_500,
  /** The browser never said it started playing: stop waiting to hear so. Longer than a dead connection lasts, for the same reason. */
  noSign: 15_000,
};

/** A stretch of the student's speech: its words, and its sound where that is kept. */
interface Part {
  text: string;
  sound: Uint8Array[];
}

interface Spoken {
  id: number;
  kind: SayKind;
  reply: Reply;
  /** It answers the student by voice, so they may still take the floor back. */
  answers: boolean;
  text: string;
  /** Paused by the browser because the student made a sound. */
  held: boolean;
  started: boolean;
  /** On the record. */
  settled: boolean;
  played: boolean;
  gap: number | null;
  /** Resolves when the student can no longer take the floor back. */
  floor: Promise<void>;
  keepFloor: () => void;
  /** The time to take it back passed while held. */
  late: boolean;
  timer: NodeJS.Timeout | null;
  /** Who is speaking in it at this moment. */
  by: Panelist | null;
}

interface Draft {
  turn: StoredTurn;
  move: NextMove;
  reply: Reply | null;
}

type TimerName = 'commit' | 'nudge' | 'silent' | 'limit' | 'filler' | 'longest';

/** One stretch transcribed on the browser (Web Speech API) instead of Amazon Transcribe. */
class LocalHearing implements Hearing {
  private readonly done: string[] = [];
  private interim = '';
  constructor(private readonly onPartial?: (text: string) => void) {}
  accept(raw: string, final: boolean): void {
    const clean = raw.trim();
    if (final) {
      if (clean) this.done.push(clean);
      this.interim = '';
    } else {
      this.interim = clean;
    }
    const all = this.combined();
    if (all) this.onPartial?.(all);
  }
  private combined(): string {
    return asWritten([...this.done, this.interim].filter(Boolean).join(' '));
  }
  push(): void {}
  async end(): Promise<string> {
    return this.combined();
  }
  drop(): void {
    this.done.length = 0;
    this.interim = '';
  }
}

export class Conversation {
  private st: RoundState | null = null;
  private current: Spoken | null = null;
  private count = 0;
  private listening = false;
  /** What has been heard since the question, in order. Filled in as each part is transcribed. */
  private heard: Part[] = [];
  private ear: { hearing: Hearing; part: Part; local?: LocalHearing } | null = null;
  /** The sound of the answer just taken, in case they go on with it. Null where the institute keeps none. */
  private kept: { sound: Uint8Array[]; cut: boolean } | null = null;
  /** The first part of this answer was heard before the connection was lost. */
  private cut = false;
  private transcribing = 0;
  /** Everything said so far has its words. */
  private transcribed: Promise<unknown> = Promise.resolve();
  /** The page the student speaks from, and the number of the next packet of its sound. */
  private tab = '';
  private got = 0;
  private lastVoice = 0;
  /** How long they had been quiet when they last began to speak. */
  private quietFor = 0;
  private readonly rhythm = new Rhythm();
  private hearMs = 0;
  /** How this student comes across. Null where that is not wanted. */
  private moods: MoodReader | null = null;
  /** It has learnt something about them that is not stored yet. */
  private learnt = false;
  private spokeFrom = 0;
  /** Some of it was said while the interviewer was speaking. */
  private overlapped = false;
  private draft: Draft | null = null;
  /** The answer just taken, until the next question is on the record. */
  private answered: StoredTurn | null = null;
  private answerId: string = randomUUID();
  /** That answer is on the record already and is being made longer. */
  private reopened = false;
  private typedAnswer: { id: string; text: string } | null = null;
  private saving: Promise<void> = Promise.resolve();
  /** An answer that is not on the record yet, or could not be put there. */
  private unsaved: { turn: StoredTurn; input: 'voice' | 'typed' } | null = null;
  private readonly timers = new Map<TimerName, NodeJS.Timeout>();
  private began = 0;
  private before = 0;
  /** What the camera check saw in this round so far. Saved with the round. */
  private watched: Seen | null = null;
  /** Notices are stored one after another, so that they are counted right. */
  private noting: Promise<void> = Promise.resolve();
  private endsAt = Infinity;
  private wrapping = false;
  private typing = false;
  private nudged = false;
  /** They are in the middle of an answer and were interrupted: they get time to pick up the thread. */
  private interrupted = false;
  private closed = false;
  private left: Promise<void> | null = null;
  private failed = false;
  private finishing: Promise<void> | null = null;

  constructor(private readonly d: Deps, private readonly interview: InterviewRow, private readonly wire: Wire, private readonly payer: Payer) {}

  // ---------------------------------------------------------------------------
  // From the browser
  // ---------------------------------------------------------------------------

  async start(o: Extract<FromBrowser, { t: 'start' }>): Promise<void> {
    const { round } = o;
    if (this.began) return;
    if (!this.interview.plan.rounds[round]) return this.wire.close(CLOSE.bad, 'no such round');
    this.began = Date.now();
    const moods = this.interview.moods && o.moods !== false;
    const [st, usual, kept] = await Promise.all([
      RoundState.load(this.d.db, this.interview, round),
      moods ? loadUsual(this.d.db, this.interview.user_id) : null,
      this.d.db.one<{ elapsed_ms: number; half: Half | null; watch: Seen | null; away: number }>(sql`
        select elapsed_ms, half, watch, extract(epoch from now() - updated_at)::float8 as away from interview_rounds where interview_id = ${this.interview.id} and round = ${round}`),
    ]);
    if (this.closed) return;
    this.st = st;
    this.moods = usual && new MoodReader(usual);
    this.typing = o.typed === true;
    if (st.isDone) return this.wire.send({ t: 'over', round, next: st.nextRound });
    this.before = kept?.elapsed_ms ?? 0;
    this.watched = kept?.watch ?? null;
    this.began = Date.now();
    const limitMs = minutesOf(this.interview.plan) * 60_000;
    // Someone who comes back with the clock run out still gets to answer.
    const left = Math.max(TIMES.comeback, limitMs - this.before);
    this.endsAt = Date.now() + left;
    this.after('limit', left, () => this.timeUp());
    if (this.interview.watch && kept?.half && kept.half.tab !== o.tab) {
      await noteAway(this.d.db, this.interview.id, round, { slot: this.last()?.slot ?? null, elapsed: this.before, seconds: kept.away });
    }
    await saveRound(this.d.db, st, 'active', null);
    if (this.closed) return;

    this.tab = o.tab ?? '';
    const got = this.pickUp(st, kept?.half ?? null, o.spoken ?? 0);
    const last = st.turns[st.turns.length - 1];
    const listening = last?.role === 'interviewer' && last.turnId === o.heard;
    this.wire.send({
      t: 'round', round, title: st.title, elapsedMs: this.before, limitMs, questions: st.spec.slots.length, at: last ? (last.slot === null ? 0 : last.slot + 1) : st.hasIntro ? 0 : 1, listening, got, by: st.speaker,
    });
    if (this.heard.length) this.showHeard();
    const { people } = st;
    void this.d.clips.prepare([
      ...people.flatMap((by) => STOCK_LINES.map((text) => ({ text, by }))),
      ...people.flatMap((by) => BRIDGES.map((text) => ({ text, by }))),
      ...(st.hasIntro ? [{ text: INTRO_PROMPT, by: this.host }, { text: INTRO_BRIDGE, by: this.host }] : []),
      { text: st.nextRound ? END_ROUND : END_INTERVIEW, by: this.host },
      ...(st.spec.returns ? people.flatMap((by) => COMING_BACK.map((text) => ({ text, by }))) : []),
    ]).catch((err: Error) => this.d.log.warn({ err }, 'stock lines not recorded'));
    if (listening) {
      this.interrupted = true;
      this.listen();
    } else this.advance();
  }

  /**
   * Whatever they had said when the connection dropped. Gives the number of the
   * next packet of sound wanted from this page, or null when that is unknown.
   */
  private pickUp(st: RoundState, half: Half | null, spoken: number): number | null {
    const got = half && half.tab === this.tab ? half.got : null;
    const last = st.turns[st.turns.length - 1];
    const question = last?.role === 'candidate' ? st.turns[st.turns.length - 2] : last;
    const text = (question && half?.question === question.turnId && half.text) || '';
    if (last?.role === 'candidate' && (text || (got !== null && spoken > got))) {
      // The first part was already taken as the answer when they went on.
      st.turns = st.turns.slice(0, -1);
      this.answerId = last.turnId;
      this.reopened = true;
      this.heard = [{ text: text || last.text, sound: [] }];
    } else if (text) this.heard = [{ text, sound: [] }];
    this.cut = this.heard.length > 0;
    this.got = got ?? 0;
    return got;
  }

  /** The student began to make a sound. `hold` is the utterance the browser paused for it, `n` the number of the first packet, `local` uses browser-recognised words for drills. */
  voiceOn(hold?: number, n?: number, local = false): void {
    if (n !== undefined) this.got = n;
    const s = this.current;
    const canHold = Boolean(s?.answers && !s.settled && (hold === s.id || !s.started));
    // The browser paused something that can no longer be taken back.
    if (hold !== undefined && !(canHold && hold === s!.id)) this.wire.send({ t: 'resume', id: hold });
    if (!this.st || this.finishing || this.ear) return;
    this.clear('commit');
    this.clear('nudge');
    this.dropDraft();
    this.quietFor = Date.now() - this.lastVoice;
    this.spokeFrom = Date.now();
    // The reply is a few seconds away: have the connection open by then.
    this.d.model.warm();
    if (s?.kind === 'nudge') this.hush(s);
    else if (canHold) s!.held = true;
    else if (s) this.overlapped = true;
    const part: Part = { text: '', sound: [] };
    this.heard.push(part);
    const onPartial = (text: string) => {
      part.text = text;
      this.showHeard();
    };
    // Only daily drills without audio recording use browser speech; rounds, mocks, panels and recorded sessions always use Transcribe.
    if (local && this.interview.kind === 'drill' && !this.interview.keep_sound) {
      const browser = new LocalHearing(onPartial);
      this.ear = { hearing: browser, part, local: browser };
    } else {
      const hearing = this.d.speech.hear({ payer: this.payer, onPartial });
      this.ear = { hearing, part };
    }
    this.watchLine();
    this.after('longest', TIMES.longestAnswer, () => void this.voiceOff(0));
  }

  /** Words recognised on the browser for the open local stretch. */
  heardText(text: string, final: boolean): void {
    if (!this.ear?.local || this.finishing) return;
    this.ear.local.accept(text, final);
    this.watchLine();
  }

  /** `packet` is the same sound as it came in: a quarter of the size, and what is kept. */
  sound(pcm: Buffer, packet?: Uint8Array): void {
    this.got += 1;
    if (!this.ear || this.ear.local) return;
    if (packet && this.interview.keep_sound) this.ear.part.sound.push(packet);
    this.ear.hearing.push(pcm);
    this.watchLine();
  }

  /** They have been quiet for `silence` ms. */
  async voiceOff(silence: number): Promise<void> {
    const ear = this.ear;
    if (!ear) return;
    this.ear = null;
    this.clear('silent');
    this.clear('longest');
    this.lastVoice = Date.now() - silence;
    const stretch = this.moods?.spoke(this.spokeFrom, this.lastVoice);
    const before = this.heard.some((h) => h !== ear.part && h.text.trim());
    // The running transcript is nearly always complete by now, so the reply is begun without waiting for the final one.
    if (this.listening && !this.overlapped && ear.part.text) this.getReady();
    const words = this.transcribe(ear, stretch);
    this.transcribed = Promise.all([this.transcribed, words]);
    await words;
    if (this.closed || this.finishing) return;
    if (this.listening && before && ear.part.text.trim()) this.rhythm.wentOn(this.quietFor);
    const s = this.current;
    if (s?.held && !this.ear && !this.transcribing) {
      const more = this.words();
      if (more && !isNod(more) && !onlyEchoes(more, s.text)) {
        this.rhythm.wentOn(this.quietFor);
        await this.takeBack(s);
      } else {
        // A cough, or our own voice through their speakers.
        this.forgetHeard();
        s.held = false;
        this.wire.send({ t: 'resume', id: s.id });
        if (s.late) s.keepFloor();
      }
    }
    this.showHeard();
    this.consider();
  }

  /** The final words of a stretch that has ended. */
  private async transcribe(ear: { hearing: Hearing; part: Part }, stretch?: Stretch): Promise<void> {
    this.transcribing += 1;
    const asked = performance.now();
    try {
      ear.part.text = await ear.hearing.end();
      this.hearMs = Math.round(performance.now() - asked);
    } catch (err) {
      // Left as far as the running transcript got. Without even that, they have to say it again.
      this.d.log.warn({ err }, 'an answer could not be transcribed');
      if (!ear.part.text && !this.closed) this.wire.send({ t: 'trouble', message: 'That could not be heard. Please say it again, or type it.', fatal: false });
    } finally {
      this.transcribing -= 1;
    }
    if (!stretch || !this.moods || ear.part.text.trim()) return;
    // How a cough sounded is no part of how the answer did.
    this.moods.wordless(stretch);
    if (this.listening && !this.closed) this.wire.send({ t: 'mood', mood: this.moods.read(this.words()) });
  }

  /** How they sounded and looked in the last few seconds of speaking. */
  signs({ tone, face }: Extract<FromBrowser, { t: 'signs' }>): void {
    if (!this.moods || !this.ear || this.finishing) return;
    if (tone) this.moods.tone(tone);
    if (face) this.moods.face(face);
    if (this.listening) this.wire.send({ t: 'mood', mood: this.moods.read(this.words()) });
  }

  /** A typed answer. Reading is quicker than listening, so it may come before the question has been read out. */
  type(id: string, text: string): void {
    if (this.finishing) return;
    // Sent again after a lost connection, although it was saved before that.
    if (this.st?.turns.some((t) => t.turnId === id)) return this.wire.send({ t: 'answer', id, text });
    this.typedAnswer = { id, text };
    this.takeTyped();
  }

  /** The browser started to play it, `gap` ms after the student's last word. */
  first(id: number, gap: number | null): void {
    const s = this.current;
    if (s?.id !== id || s.started) return;
    s.started = true;
    s.gap = gap;
    this.keepFloorAfter(s, YIELD_MS + 150);
  }

  played(id: number): void {
    const s = this.current;
    if (s?.id !== id || s.held) return;
    s.played = true;
    s.keepFloor();
    if (s.settled) this.listen();
  }

  repeat(): void {
    if (!this.listening || this.ear || this.wrapping) return;
    this.clear('commit');
    this.dropDraft();
    this.sayAgain('repeat');
  }

  /** The fair play check on their device noticed something, or it is over. */
  async notice(n: Extract<FromBrowser, { t: 'notice' }>): Promise<void> {
    const { st, interview } = this;
    if (!st || st.isDone || !interview.watch) return;
    const notice = { id: n.id, kind: n.kind, slot: this.last()?.slot ?? null, at: this.elapsed() - n.ago, seconds: n.lasted === null ? null : Math.round(n.lasted / 1_000) };
    // One that cannot be stored takes those behind it along. The page sends them all again.
    const stored = this.noting.then(() => saveNotice(this.d.db, interview.id, st.round, notice));
    this.noting = stored;
    await stored.finally(() => {
      if (this.noting === stored) this.noting = Promise.resolve();
    });
    this.wire.send({ t: 'noted', id: n.id, over: n.lasted !== null });
  }

  seen({ camera, watched, seen, faced }: Extract<FromBrowser, { t: 'seen' }>): void {
    if (this.interview.watch === 'camera') this.watched = addSeen(this.watched, { camera, watched, seen, faced });
  }

  /** Close the round now and keep whatever was said. */
  finish(): Promise<void> {
    return (this.finishing ??= this.wrapUp());
  }

  /** The connection is gone. Half an answer waits for the student to come back. */
  leave(): Promise<void> {
    return (this.left ??= this.putAway());
  }

  private async putAway(): Promise<void> {
    this.closed = true;
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.dropDraft();
    if (this.current?.timer) clearTimeout(this.current.timer);
    this.current?.reply.cancel();
    const st = this.st;
    const ear = this.ear;
    this.ear = null;
    if (!st) return ear?.hearing.drop();
    const elapsed = this.elapsed();
    if (this.finishing && (await this.finishing.then(() => true, () => false))) return;
    if (ear) await this.transcribe(ear);
    await this.transcribed;
    await this.saving.catch(() => undefined);
    await this.noting.catch(() => undefined);
    await this.storeUsual();
    await saveRound(this.d.db, st, 'active', elapsed, this.half(), this.watched).catch((err: Error) => this.d.log.warn({ err }, 'half an answer was not saved'));
  }

  private half(): Half {
    const arrived: Half = { tab: this.tab, got: this.got };
    const question = this.last()?.turnId;
    // Taken as their answer already. They may have been adding to it.
    const taken = this.unsaved?.turn ?? (this.listening || this.current?.settled ? null : this.answered);
    if (!question || !(taken || this.listening)) return arrived;
    let more = this.words();
    if ((taken && isNod(more)) || (this.overlapped && (isNod(more) || isEcho(more, this.question())))) more = '';
    if (!more && !this.unsaved) return arrived;
    return { ...arrived, question, text: `${taken?.text ?? ''} ${more}`.trim() };
  }

  // ---------------------------------------------------------------------------
  // Listening
  // ---------------------------------------------------------------------------

  private listen(): void {
    if (this.closed || this.finishing) return;
    this.current = null;
    this.answered = null;
    this.listening = true;
    if (this.typedAnswer) return this.takeTyped();
    this.wire.send({ t: 'listen' });
    if (this.wrapping && !this.ear && !this.words()) return this.sayClosing(false);
    if (this.interrupted && !this.ear) this.lastVoice = Date.now() + TIMES.thread;
    // How long they take to begin says something, unless they are picking up a thread. A nudge does not start that anew.
    if (!this.nudged) this.moods?.asked(this.interrupted ? null : Date.now());
    this.interrupted = false;
    this.consider();
  }

  private words(): string {
    return this.heard.map((h) => h.text.trim()).filter(Boolean).join(' ');
  }

  /** Those were no words of an answer. */
  private forgetHeard(): void {
    this.heard = [];
    this.cut = false;
    this.moods?.unsaid();
  }

  private showHeard(): void {
    if (!this.closed) this.wire.send({ t: 'hear', text: this.words() });
  }

  /** After each silence: is that the whole answer? */
  private consider(): void {
    const st = this.st;
    if (!st || !this.listening || this.ear || this.transcribing || this.finishing || this.closed) return;
    const text = this.words();
    if (this.overlapped && text && (isNod(text) || isEcho(text, this.question()))) {
      this.forgetHeard();
      this.showHeard();
    }
    this.overlapped = false;
    if (!this.words()) {
      this.dropDraft();
      return this.armNudge();
    }
    if (!this.wrapping && isRepeatRequest(text)) {
      this.forgetHeard();
      this.showHeard();
      this.dropDraft();
      return this.sayAgain('repeat');
    }
    const turn = st.answer(this.answerId, text);
    if (!turn) return;
    const wait = this.waitFor(text);
    // Most pauses inside an answer are short. Not starting too early saves a wasted reply.
    if (wait <= TIMES.headStart) {
      this.prepare(turn);
      this.after('commit', wait, () => this.commit('voice'));
    } else {
      this.dropDraft();
      this.after('commit', wait - TIMES.headStart, () => {
        this.prepare(turn);
        this.after('commit', TIMES.headStart, () => this.commit('voice'));
      });
    }
  }

  /** How much longer they must stay quiet for these words to be their answer. */
  private waitFor(text: string): number {
    const mood = this.moods?.read(text);
    return Math.max(0, patience(text, this.rhythm.wait + extraPatience(mood)) - (Date.now() - this.lastVoice));
  }

  /** Begins the reply to what has been heard so far, if it will be due soon. */
  private getReady(): void {
    const text = this.words();
    if (this.waitFor(text) > TIMES.headStart || isRepeatRequest(text)) return;
    const turn = this.st?.answer(this.answerId, text);
    if (turn) this.prepare(turn);
  }

  private takeTyped(): void {
    const a = this.typedAnswer;
    const st = this.st;
    const s = this.current;
    // Not on the record yet: settle() comes back here in a moment.
    if (!a || !st || this.finishing || (!this.listening && !s?.settled)) return;
    this.typedAnswer = null;
    if (this.ear) {
      this.ear.hearing.drop();
      this.ear = null;
      this.clear('silent');
      this.clear('longest');
    }
    this.clear('commit');
    this.dropDraft();
    this.forgetHeard();
    if (s) this.hush(s);
    const turn = st.answer(this.reopened ? this.answerId : a.id, a.text);
    if (!turn) return;
    this.lastVoice = Date.now();
    this.prepare(turn);
    this.commit('typed');
  }

  private prepare(answer: StoredTurn): void {
    if (this.draft && sameAnswer(this.draft.turn.text, answer.text)) {
      // On the record goes the mood that the reply was written for.
      this.draft.turn = { ...answer, mood: this.draft.turn.mood };
      return;
    }
    this.dropDraft();
    const st = this.st!;
    const turn = { ...answer, mood: this.moods?.read(answer.text) ?? null };
    const turns = [...st.turns, turn];
    const move: NextMove = this.wrapping || this.endsAt - Date.now() < TIMES.lastQuestion ? { type: 'round_over' } : st.move(turns, this.roomy(turn));
    const manner = mannerFor(turn.mood);
    this.draft = { turn, move, reply: move.type === 'ask' || move.type === 'intro' ? this.compose((signal) => respond(this.d.model, st, turns, move, { signal, payer: this.payer }), manner) : null };
  }

  /** All planned questions still fit when one more is asked now. */
  private roomy(now: StoredTurn): boolean {
    const reached = Math.max(-1, now.slot ?? -1, ...this.st!.turns.map((t) => t.slot ?? -1));
    const left = this.st!.spec.slots.length - 1 - reached;
    return this.endsAt - Date.now() > (left + 1) * TIMES.perQuestion;
  }

  private dropDraft(): void {
    this.draft?.reply?.cancel();
    this.draft = null;
  }

  /** That was the answer. */
  private commit(input: 'voice' | 'typed'): void {
    const d = this.draft;
    if (!d || this.closed || this.finishing) return;
    this.draft = null;
    this.clear('commit');
    this.clear('nudge');
    if (this.current) this.hush(this.current);
    this.listening = false;
    this.kept = this.interview.keep_sound && input === 'voice' ? { sound: this.heard.flatMap((h) => (h.text.trim() ? h.sound : [])), cut: this.cut } : null;
    this.heard = [];
    this.cut = false;
    this.moods?.taken();
    this.nudged = false;
    this.answered = d.turn;
    this.saving = this.keep(d.turn, input);
    this.saving.catch((err: Error) => this.fail(err));
    this.wire.send({ t: 'answer', id: d.turn.turnId, text: d.turn.text });
    if (d.turn.mood) this.wire.send({ t: 'mood', mood: d.turn.mood });
    const voice = input === 'voice';
    if (!d.reply || (d.move.type !== 'ask' && d.move.type !== 'intro')) return this.sayClosing(voice);
    this.ask(d.reply, d.move, voice, voice ? { silence: Date.now() - this.lastVoice, hear: this.hearMs } : undefined);
    const s = this.current!;
    this.after('filler', TIMES.filler, () => {
      if (this.current !== s || s.held || d.reply!.sounding) return;
      for (const p of this.d.clips.inMemory(FILLERS[this.count % FILLERS.length]!, this.st!.speaker) ?? []) this.wire.sound(s.id, p);
    });
  }

  private async keep(turn: StoredTurn, input: 'voice' | 'typed'): Promise<void> {
    this.unsaved = { turn, input };
    const kept = (this.reopened && (await reviseAnswer(this.d.db, this.st!, turn))) || (await saveAnswer(this.d.db, this.st!, turn, { input }));
    this.unsaved = null;
    if (!kept) throw new PlaceTaken();
    // The answer counts, not its sound: the interview does not wait for it.
    if (this.kept?.sound.length) void saveSound(this.d.db, this.interview.id, turn.turnId, this.kept.sound, this.kept.cut).catch((err: Error) => this.d.log.warn({ err }, 'the sound of an answer was not saved'));
  }

  /** The interviewer spoke too soon. Their words go; the student's answer continues. */
  private async takeBack(s: Spoken): Promise<void> {
    await this.saving.catch(() => undefined);
    if (this.current !== s || this.closed || !this.answered) return;
    this.hush(s);
    const st = this.st!;
    const before = this.answered;
    st.turns = st.turns.filter((t) => t.turnId !== before.turnId);
    // Its place in the record is kept, and the longer answer replaces it.
    this.answerId = before.turnId;
    this.reopened = true;
    this.heard = [{ text: before.text, sound: this.kept?.sound ?? [] }, ...this.heard];
    this.cut = this.kept?.cut ?? false;
    this.moods?.goesOn();
    this.unsaved = null;
    this.answered = null;
    this.overlapped = false;
    this.listening = true;
  }

  // ---------------------------------------------------------------------------
  // Speaking
  // ---------------------------------------------------------------------------

  private compose(words: Words, manner: Manner | null = null): Reply {
    return new Reply(words, { speech: this.d.speech, clips: this.d.clips, payer: this.payer, log: this.d.log, manner });
  }

  /** That answer is finished: it is now a part of how they usually are. */
  private learn(answer: string): void {
    if (!this.moods) return;
    this.moods.keep(answer);
    this.learnt = true;
  }
  private async storeUsual(): Promise<void> {
    if (!this.moods || !this.learnt) return;
    this.learnt = false;
    // The interview matters more than what is remembered of it.
    await saveUsual(this.d.db, this.interview.user_id, this.moods.usual).catch((err: Error) => this.d.log.warn({ err }, 'how a student usually is was not saved'));
  }

  /** Works out what comes next from what is stored, and says it. */
  private advance(): void {
    const st = this.st!;
    const move = st.move();
    if (move.type === 'round_over') return this.sayClosing(false);
    if (move.type === 'replay') return this.sayAgain('question');
    this.ask(this.compose((signal) => respond(this.d.model, st, st.turns, move, { signal, payer: this.payer })), move, false);
  }

  private ask(reply: Reply, move: Ask, answers: boolean, timing?: { silence: number; hear: number }, again = false): void {
    this.say('question', answers, reply, async (s, o) => {
      const st = this.st!;
      await this.saving;
      if (!o || o.type === 'broken') {
        if (again) throw new Error('no reply could be made');
        // The model stopped half way through its own question. Go on to the approved one.
        const plain: Ask = move.type === 'intro' ? { type: 'intro' } : { type: 'ask', slot: move.slot, mayFollowUp: false };
        return this.ask(this.compose((signal) => respond(this.d.model, st, st.turns, plain, { signal, payer: this.payer })), plain, false, undefined, true);
      }
      if (o.type === 'over') return this.sayClosing(false);
      const turn = await saveSaid(this.d.db, st, o, {
        timing: timing ? Object.fromEntries(Object.entries({ ...timing, ...reply.timing, gap: s.gap }).filter((e): e is [string, number] => typeof e[1] === 'number')) : undefined,
      });
      if (!turn) throw new PlaceTaken();
      if (timing && this.answered) {
        // Where the time between their last word and our first sound went.
        this.d.log.info({ interview: this.interview.id, ...timing, ...reply.timing, gap: s.gap, wait: this.rhythm.wait }, 'reply');
        this.rhythm.answered(this.answered.text);
      }
      if (this.answered) this.learn(this.answered.text);
      this.answerId = randomUUID();
      this.reopened = false;
      this.wire.send({ t: 'asked', id: s.id, turnId: turn.turnId, text: turn.text, remark: st.remark(turn), at: turn.slot === null ? 0 : turn.slot + 1, followUp: turn.kind === 'followup', ...(turn.purpose ? { purpose: turn.purpose } : {}), by: st.speaker });
      void saveRound(this.d.db, st, 'active', this.elapsed(), null, this.watched).catch((err: Error) => this.d.log.warn({ err }, 'round time not saved'));
      this.settle(s);
    });
  }

  private last(): StoredTurn | undefined {
    return [...(this.st?.turns ?? [])].reverse().find((t) => t.role === 'interviewer');
  }

  /** The open question on its own, without the remark that came before it. */
  private question(): string {
    const last = this.last();
    if (!last) return '';
    if (last.slot === null) return INTRO_PROMPT;
    return ((last.kind === 'main' || last.purpose === 'return') && this.st!.spec.slots[last.slot]?.question) || last.text;
  }

  private sayAgain(kind: 'question' | 'repeat'): void {
    const last = this.last();
    if (!last) return this.advance();
    this.listening = false;
    this.interrupted = this.words() !== '';
    const slot = last.slot === null ? undefined : this.st!.spec.slots[last.slot];
    const isFixed = last.slot === null || ((last.kind === 'main' || last.purpose === 'return') && !slot?.personal);
    const isAsk = last.slot === null || last.kind === 'main' || last.purpose === 'return';
    this.say(kind, false, this.compose(line(this.question(), isFixed, this.st!.speaker, isAsk)), async (s) => {
      this.wire.send({ t: 'asked', id: s.id, turnId: last.turnId, text: last.text, remark: this.st!.remark(last), at: last.slot === null ? 0 : last.slot + 1, followUp: last.kind === 'followup', ...(last.purpose ? { purpose: last.purpose } : {}), by: this.st!.speaker });
      this.settle(s);
    });
  }

  /** Who opens and closes the round. */
  private get host(): Panelist {
    return this.st!.round === 'panel' ? 'hr' : (this.st!.people[0] ?? 'hr');
  }

  private sayClosing(answers: boolean): void {
    this.listening = false;
    this.say('closing', answers, this.compose(line(this.st!.nextRound ? END_ROUND : END_INTERVIEW, true, this.host)), () => this.finish());
  }

  private armNudge(): void {
    if (this.typing || this.nudged || this.wrapping) return;
    this.after('nudge', TIMES.nudge, () => {
      if (!this.listening || this.ear || this.words()) return;
      this.nudged = true;
      this.say('nudge', false, this.compose(line(NUDGE, true, this.st!.speaker)), async (s) => this.settle(s));
    });
  }

  private say(kind: SayKind, answers: boolean, reply: Reply, done: (s: Spoken, o: Outcome | null) => Promise<void>): void {
    let keepFloor: () => void = () => undefined;
    const floor = new Promise<void>((r) => (keepFloor = r));
    const s: Spoken = {
      id: ++this.count, kind, reply, answers, text: '', held: false, started: false, settled: false, played: false, gap: null, floor, keepFloor, late: false, timer: null, by: null,
    };
    if (!answers) keepFloor();
    this.current = s;
    this.clear('nudge');
    this.wire.send({ t: 'say', id: s.id, kind, reply: answers });
    reply.release((b) => {
      if (this.current !== s || this.closed) return;
      if ('packet' in b) this.wire.sound(s.id, b.packet);
      else if ('text' in b) {
        s.text += b.text;
        this.wire.send({ t: 'text', id: s.id, text: b.text, ...(b.ask ? { ask: true } : {}) });
      } else if ('by' in b && !('voiceless' in b)) {
        // With one interviewer there is nothing to tell.
        if (b.opens || (s.by !== b.by && this.st!.people.length > 1)) this.wire.send({ t: 'by', id: s.id, by: b.by, ...(b.opens ? { opens: true } : {}) });
        s.by = b.by;
      } else this.wire.send({ t: 'voiceless', id: s.id, text: b.voiceless, ...(b.pace ? { pace: b.pace } : {}), ...(b.by ? { by: b.by } : {}) });
    });
    void (async () => {
      let o: Outcome | null = null;
      try {
        o = await reply.finished;
      } catch (err) {
        this.d.log.warn({ err }, 'reply failed');
      }
      if (this.current !== s || this.closed) return;
      this.wire.send({ t: 'end', id: s.id });
      // If the browser never says it started playing, do not wait for ever.
      if (answers && !s.timer) this.keepFloorAfter(s, TIMES.noSign);
      await floor;
      if (this.current !== s || this.closed) return;
      await done(s, o);
    })().catch((err: Error) => this.fail(err));
  }

  private keepFloorAfter(s: Spoken, ms: number): void {
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      if (s.held) s.late = true;
      else s.keepFloor();
    }, ms);
  }

  /** It is on the record. When it has also been heard, the student has the floor. */
  private settle(s: Spoken): void {
    if (this.current !== s) return;
    s.settled = true;
    if (this.typedAnswer) this.takeTyped();
    else if (s.played) this.listen();
  }

  /** Stop saying it. */
  private hush(s: Spoken): void {
    if (s.timer) clearTimeout(s.timer);
    s.reply.cancel();
    if (this.current === s) this.current = null;
    if (!s.played) this.wire.send({ t: 'stop', id: s.id });
  }

  // ---------------------------------------------------------------------------
  // Ending
  // ---------------------------------------------------------------------------

  private timeUp(): void {
    if (this.wrapping || this.finishing) return;
    this.wrapping = true;
    this.after('limit', TIMES.overtime, () => void this.finish().catch((err: Error) => this.fail(err)));
    // Nothing being said: close now. Otherwise the answer in progress is the last.
    if (this.listening && !this.ear && !this.transcribing && !this.words()) this.sayClosing(false);
  }

  private async wrapUp(): Promise<void> {
    const st = this.st;
    if (!st) return;
    const ear = this.ear;
    this.ear = null;
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.dropDraft();
    if (this.current && this.current.kind !== 'closing') this.hush(this.current);
    if (ear) await this.transcribe(ear);
    await this.transcribed;
    await this.saving.catch(() => undefined);
    await this.noting.catch(() => undefined);
    const { turn: before, input } = this.unsaved ?? { turn: null, input: 'voice' as const };
    const more = this.words();
    const text = `${before?.text ?? ''} ${isNod(more) ? '' : more}`.trim();
    const last = text ? st.answer(before?.turnId ?? this.answerId, text) : null;
    if (last) {
      if (this.interview.keep_sound && input === 'voice') this.kept = { sound: [...(before ? this.kept?.sound ?? [] : []), ...this.heard.flatMap((h) => (h.text.trim() ? h.sound : []))], cut: this.cut };
      this.heard = [];
      const turn = { ...last, mood: this.moods?.read(text) ?? null };
      this.moods?.taken();
      await this.keep(turn, input);
      this.wire.send({ t: 'answer', id: turn.turnId, text: turn.text });
    }
    if (last ?? this.answered) this.learn((last ?? this.answered)!.text);
    await this.storeUsual();
    if (!st.isDone) await saveRound(this.d.db, st, 'complete', this.elapsed(), null, this.watched);
    const next = st.nextRound;
    if (!next && (await closeInterview(this.d.db, this.interview)) === 'reported') this.d.jobs.kick();
    this.wire.send({ t: 'over', round: st.round, next });
  }

  private elapsed(): number {
    return this.before + (this.began ? Date.now() - this.began : 0);
  }

  private fail(err: Error): void {
    if (this.closed || this.failed) return;
    this.failed = true;
    if (err instanceof InterviewClosed) return this.wire.close(CLOSE.finished, 'finished');
    if (err instanceof PlaceTaken) return this.wire.close(CLOSE.takenOver, 'open somewhere else');
    this.d.log.error({ err }, 'interview step failed');
    this.wire.send({ t: 'trouble', message: 'Something went wrong on our side. Your answers are saved.', fatal: true });
  }

  // ---------------------------------------------------------------------------
  // Timers
  // ---------------------------------------------------------------------------

  private after(name: TimerName, ms: number, work: () => void): void {
    this.clear(name);
    this.timers.set(name, setTimeout(() => {
      this.timers.delete(name);
      if (!this.closed) work();
    }, ms));
  }
  private clear(name: TimerName): void {
    clearTimeout(this.timers.get(name));
    this.timers.delete(name);
  }
  private watchLine(): void {
    this.after('silent', TIMES.silentLine, () => void this.voiceOff(TIMES.silentLine));
  }
}

/** Someone else wrote the next line of this interview: another tab, or another device. */
class PlaceTaken extends Error {}

/** Words that are already known, as if they had been written just now. */
function line(text: string, fixed: boolean, by: Panelist, ask = false): Words {
  return async function* (): AsyncGenerator<Piece, Outcome> {
    yield { text, fixed, by, ...(ask ? { ask: true as const } : {}) };
    return { type: 'over' };
  };
}

/** Every word of it is one the interviewer is saying right now. */
function onlyEchoes(heard: string, saying: string): boolean {
  const list = (t: string) => t.toLowerCase().match(/[a-z0-9']+/g) ?? [];
  const said = new Set(list(saying));
  return list(heard).every((w) => said.has(w));
}
