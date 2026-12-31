/**
 * One round of an interview as the page sees it.
 *
 * The server runs the conversation. This keeps the line open, plays what comes,
 * lets the student take the floor back when the interviewer spoke too soon, and
 * holds everything the screen shows. It knows nothing about React or about real
 * microphones, so it is tested against the real server without a browser.
 */

import { FACE_PARTS, type Look, type Mood, type Tone } from '../../shared/mood';
import type { Panelist } from '../../shared/panel';
import { askOf, remarkOf, type Purpose } from '../../shared/plannedTurn';
import type { Round } from '../../shared/rounds';
import { CLOSE, YIELD_MS, type FromBrowser, type FromServer, type SayKind } from '../../shared/voice';
import type { Seen } from '../../shared/watch';
import type { WatchNotice } from '../watch/watcher';
import { Line, type Socket } from './line';
import type { MouthEvents } from './sound';

export interface Turn {
  id: string;
  role: 'interviewer' | 'candidate';
  text: string;
  /** What of it is about the answer before. */
  remark?: string;
}

/** What a round needs of the sound. `Sound` does this in a browser. */
export interface Voice {
  on: MouthEvents;
  begin(id: number, held: boolean): void;
  play(message: Uint8Array): void;
  say(id: number, text: string, pace?: number, by?: Panelist): void;
  mark(id: number, by: Panelist, opens?: boolean): void;
  end(id: number): void;
  hold(id: number): void;
  carryOn(id: number): void;
  drop(id: number): void;
  clear(): void;
}

export interface RoomView {
  /** `away` while a lost connection is being made again. */
  state: 'opening' | 'live' | 'away' | 'over' | 'stopped';
  /** Who has the floor. `nobody` while the interviewer thinks. */
  floor: 'them' | 'you' | 'nobody';
  /** Who on the panel speaks, or did last. */
  by: Panelist;
  /** The microphone hears the student right now. */
  talking: boolean;
  title: string;
  at: number;
  questions: number;
  /** When the round's clock stood at zero, in `Date.now()` time. */
  since: number | null;
  limitMs: number;
  /** The question on the record, without what was said about the answer before it. */
  question: string;
  /** What was said about the answer before it. */
  remark: string;
  followUp: boolean;
  /** Why the interviewer stayed on the subject, when they did. */
  purpose: Purpose | null;
  /** How the student comes across, as far as the interviewer can tell. */
  mood: Mood | null;
  /** The question on the record is what the interviewer made of that mood. False again as soon as there is something new to go by. */
  answered: boolean;
  /** What the interviewer is saying at this moment. */
  saying: { kind: SayKind; text: string; /** About the last answer. */ remark: string; /** That part is over, or there was none. */ asking: boolean } | null;
  /** The student's words so far. */
  hearing: string;
  turns: Turn[];
  notice: string | null;
  why: 'elsewhere' | 'refused' | 'finished' | 'failed' | null;
  /** The round after this one, once it is over. */
  next: Round | null;
}

export interface RoomOptions {
  url: string;
  round: Round;
  title: string;
  /** Who opens the round. */
  by?: Panelist;
  /** Null when there is no sound at all: everything is read instead. */
  voice: Voice | null;
  /** The student will type, so silence means nothing. */
  typed: boolean;
  /** False when they do not want the interviewer to notice how they come across. */
  moods?: boolean;
  turns?: Turn[];
  /** Asked when the server keeps refusing: may this person still be here? */
  allowed?: () => Promise<boolean>;
  connect?: (url: string) => Socket;
}

interface Said {
  id: number;
  kind: SayKind;
  reply: boolean;
  text: string;
  /** Where the question begins in the words. */
  cut: number | null;
  asking: boolean;
  startedAt: number | null;
  held: boolean;
  played: boolean;
  turnId: string | null;
}

/** Some speech without a pause in it. Kept until it is certain that it will not be needed again. */
interface Stretch {
  /** The number of its first packet. Packets are counted for as long as the page is open. */
  from: number;
  packets: Uint8Array[];
  /** Null while they are still speaking. */
  silence: number | null;
}
/** Packets: the last minute. */
const KEEP = 1_875;
/** After this many false alarms the student's speakers are leaking into the microphone. */
const FALSE_ALARMS = 2;
/** Milliseconds. An interview that nobody touches is closed after three hours. */
const LONGEST = 3 * 3_600_000;
const LOST = 'Connection lost. Your answers are saved. Trying again…';
const LOST_TALKING = 'Connection lost, trying again. You can finish your answer: it is kept.';

export class Room {
  view: RoomView;
  private readonly watchers = new Set<() => void>();
  private readonly line: Line;
  private live = false;
  private said: Said | null = null;
  /** The last question that was played to its end. */
  private heard: string | undefined;
  private lastVoice: number | null = null;
  /** Kept until the next question comes: only then is it certain to be saved. */
  private typed: { id: string; text: string } | null = null;
  /** Tells the server whose sound it has been counting. */
  private readonly tab = crypto.randomUUID();
  /** What the student said since the last question. */
  private spoken: Stretch[] = [];
  /** The number of the next packet. */
  private count = 0;
  /** Packets before this number belong to an answer that was taken. */
  private taken = 0;
  private falseAlarms = 0;
  private failures = 0;
  /** What was read off their face since the last time it was sent. */
  private looks: number[][] = [];
  /** What the fair play check noticed and the server has not confirmed yet. */
  private readonly noticed = new Map<string, WatchNotice>();
  private watched = { watched: 0, seen: 0, faced: 0 };
  private ending: { next: Round | null; limit: ReturnType<typeof setTimeout> } | null = null;
  private leaving = false;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly o: RoomOptions) {
    this.view = {
      state: 'opening', floor: 'nobody', by: o.by ?? 'hr', talking: false, title: o.title, at: 1, questions: 0, since: null, limitMs: 0, question: '', remark: '', followUp: false, purpose: null, mood: null, answered: false, saying: null,
      hearing: '', turns: o.turns ?? [], notice: null, why: null, next: null,
    };
    if (o.voice) o.voice.on = { first: (id, at) => this.first(id, at), played: (id) => this.played(id), by: (id, by, opens) => this.speaks(id, by, opens) };
    this.line = new Line(o.url, { up: () => this.up(), text: (raw) => this.told(raw), sound: (b) => o.voice?.play(b), down: (code, failures) => this.down(code, failures) }, o.connect);
    this.line.open();
  }

  readonly subscribe = (fn: () => void): (() => void) => {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  };
  readonly read = (): RoomView => this.view;
  get round(): Round {
    return this.o.round;
  }

  private set(patch: Partial<RoomView>): void {
    this.view = { ...this.view, ...patch };
    for (const w of this.watchers) w();
  }
  private tell(m: FromBrowser): boolean {
    return this.line.send(m);
  }

  // The student ---------------------------------------------------------------

  /** They began to speak via browser speech recognition (zero-cost local STT for drills). */
  startLocal(): void {
    if (this.done) return;
    this.set({ talking: true });
    this.looks = [];
    if (!this.live) return;
    this.tell({ t: 'voice', on: true, local: true });
  }

  /** Words recognised on the browser for the open local stretch. */
  heardLocal(text: string, final: boolean): void {
    if (!this.live || !this.view.talking || !text.trim()) return;
    this.tell({ t: 'heard', text, final });
  }

  /** They began to speak. */
  start(): void {
    if (this.done) return;
    this.set({ talking: true });
    this.looks = [];
    this.spoken.push({ from: this.count, packets: [], silence: null });
    if (!this.live) return;
    const s = this.said;
    const hold = s && this.mayHold(s) ? s.id : undefined;
    if (hold !== undefined) {
      s!.held = true;
      this.o.voice?.hold(hold);
    }
    this.tell({ t: 'voice', on: true, n: this.count, ...(hold === undefined ? {} : { hold }) });
  }

  sound(packet: Uint8Array): void {
    const now = this.spoken[this.spoken.length - 1];
    if (!now || now.silence !== null) return;
    now.packets.push(packet);
    this.count += 1;
    if (this.live) this.line.sendSound(packet);
    let extra = this.spoken.reduce((n, s) => n + s.packets.length, 0) - KEEP;
    while (extra > 0) {
      const first = this.spoken[0]!;
      const cut = Math.min(extra, first.packets.length);
      first.packets.splice(0, cut);
      first.from += cut;
      extra -= cut;
      if (!first.packets.length) this.spoken.shift();
    }
  }

  /** How their voice sounded in the last second or two. */
  tone(t: Tone): void {
    this.sendSigns(t);
  }
  /** One look at their face. Only while they speak: a face that thinks or listens says something else. */
  look(parts: number[]): void {
    if (this.view.talking && parts.length === FACE_PARTS.length) this.looks.push(parts);
  }
  /** Whatever cannot be sent now is not worth keeping: it is about this moment. */
  private sendSigns(tone: Tone | null): void {
    const looks = this.looks;
    this.looks = [];
    if (this.o.moods === false || !this.live || !this.view.talking || !(tone || looks.length)) return;
    const face: Look | null = looks.length ? { looks: looks.length, parts: FACE_PARTS.map((_, i) => looks.reduce((s, l) => s + l[i]!, 0) / looks.length) } : null;
    this.tell({ t: 'signs', tone, face });
  }

  /** They have been quiet for `silence` ms. */
  stop(silence: number): void {
    if (!this.view.talking) return;
    this.sendSigns(null);
    this.set({ talking: false });
    this.lastVoice = performance.now() - silence;
    const now = this.spoken[this.spoken.length - 1];
    if (now) now.silence = silence;
    if (this.live) this.tell({ t: 'voice', on: false, silence });
  }

  type(text: string): void {
    const clean = text.trim();
    if (!clean || this.done) return;
    this.typed = { id: crypto.randomUUID(), text: clean };
    this.taken = this.count;
    this.lastVoice = performance.now();
    this.set({ hearing: '', floor: 'nobody' });
    if (this.live) this.tell({ t: 'type', ...this.typed });
  }

  repeat(): void {
    if (this.live) this.tell({ t: 'repeat' });
  }

  /** End the round now, keeping what was said. */
  finish(): void {
    if (this.done) return;
    this.leaving = true;
    if (this.live) this.tell({ t: 'finish' });
  }

  /** Something the fair play check noticed. The same id again says how long it lasted. */
  notice(n: WatchNotice): void {
    this.noticed.set(n.id, n);
    if (this.live) this.tellNotice(n);
  }
  private tellNotice(n: WatchNotice): void {
    this.tell({ t: 'notice', id: n.id, kind: n.kind, ago: Math.min(LONGEST, Math.max(0, Date.now() - n.from)), lasted: n.lasted === null ? null : Math.min(LONGEST, Math.max(0, n.lasted)) });
  }

  /** What the camera check saw since the last time. Kept while there is no connection. */
  seen(camera: Seen['camera'], s: Omit<Seen, 'camera'>): void {
    const { watched: w } = this;
    this.watched = { watched: w.watched + s.watched, seen: w.seen + s.seen, faced: w.faced + s.faced };
    if (this.live && this.tell({ t: 'seen', camera, ...this.watched })) this.watched = { watched: 0, seen: 0, faced: 0 };
  }

  /** Try once more after it stopped. */
  retry(): void {
    if (this.view.state !== 'stopped' || this.view.why === 'finished') return;
    this.failures = 0;
    this.set({ state: 'opening', why: null, notice: null });
    this.line.open();
  }

  /** The page is going away. */
  close(): void {
    this.line.close();
    this.o.voice?.clear();
    if (this.ending) clearTimeout(this.ending.limit);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.watchers.clear();
  }

  private get done(): boolean {
    return this.view.state === 'over' || this.view.state === 'stopped';
  }
  private mayHold(s: Said): boolean {
    return s.reply && !s.played && this.falseAlarms < FALSE_ALARMS && (s.startedAt === null || performance.now() - s.startedAt < YIELD_MS);
  }

  // The connection --------------------------------------------------------------

  private up(): void {
    this.tell({ t: 'start', round: this.o.round, ...(this.heard ? { heard: this.heard } : {}), typed: this.o.typed, tab: this.tab, spoken: this.count, ...(this.o.moods === false ? { moods: false } : {}) });
  }

  private down(code: number, failures: number): boolean {
    this.live = false;
    this.said = null;
    this.o.voice?.clear();
    if (this.ending) {
      this.over();
      return false;
    }
    if (code === CLOSE.takenOver) return this.halt('elsewhere', 'This interview is open somewhere else.');
    if (code === CLOSE.refused) {
      void this.o.allowed?.();
      return this.halt('refused', 'You were signed out, or your access changed. Only one device can stay signed in at a time.');
    }
    if (code === CLOSE.finished) return this.halt('finished', 'This interview is finished.');
    if (code === CLOSE.bad) return this.halt('failed', 'The interview could not carry on. Your answers are saved.');
    // The browser does not say why a connection was refused, so ask.
    if (failures >= 2) {
      void this.o.allowed?.().then((ok) => {
        if (!ok && !this.live && !this.done) {
          this.line.close();
          this.halt('refused', 'You were signed out, or your access changed. Only one device can stay signed in at a time.');
        }
      });
    }
    const answering = this.view.talking || (this.view.floor === 'you' && !this.o.typed);
    const notice = code === CLOSE.busy ? 'The service is busy. Trying again…' : answering ? LOST_TALKING : LOST;
    this.set({ state: this.view.since === null ? 'opening' : 'away', saying: null, floor: 'nobody', notice: this.view.state === 'away' ? this.view.notice : notice });
    return true;
  }

  private halt(why: NonNullable<RoomView['why']>, notice: string): false {
    this.live = false;
    this.set({ state: 'stopped', why, notice, saying: null, floor: 'nobody', talking: false });
    return false;
  }

  private told(raw: string): void {
    const m = JSON.parse(raw) as FromServer;
    switch (m.t) {
      case 'round':
        return this.opened(m);
      case 'say': {
        const held = m.reply && this.view.talking && this.falseAlarms < FALSE_ALARMS;
        this.said = { id: m.id, kind: m.kind, reply: m.reply, text: '', cut: null, asking: false, startedAt: null, held, played: false, turnId: null };
        this.o.voice?.begin(m.id, held);
        return this.set({ floor: 'nobody' });
      }
      case 'text': {
        const s = this.said;
        if (s?.id !== m.id) return;
        if (m.ask) s.cut = s.text.length;
        s.text += m.text;
        if (!this.o.voice) this.first(m.id, performance.now());
        if (s.startedAt !== null) this.set({ saying: this.saying(s) });
        return;
      }
      case 'voiceless':
        return this.o.voice?.say(m.id, m.text, m.pace, m.by);
      case 'by':
        // The words arrive long before they are heard, so the sound says when.
        return this.o.voice ? this.o.voice.mark(m.id, m.by, m.opens) : this.speaks(m.id, m.by, m.opens);
      case 'end':
        if (this.o.voice) return this.o.voice.end(m.id);
        this.first(m.id, performance.now());
        return this.played(m.id);
      case 'asked': {
        const s = this.said;
        if (s?.id === m.id) {
          s.turnId = m.turnId;
          if (s.played) this.heard = m.turnId;
        }
        const known = this.view.turns.some((t) => t.id === m.turnId);
        if (!known) {
          this.failures = 0;
          this.typed = null;
          this.spoken = this.spoken.filter((x) => x.from >= this.taken);
        }
        return this.set({
          question: askOf(m.text, m.remark), remark: m.remark, at: m.at, followUp: m.followUp, purpose: m.purpose ?? null, answered: this.view.mood !== null, hearing: '',
          turns: known ? this.view.turns : [...this.view.turns, { id: m.turnId, role: 'interviewer', text: m.text, remark: m.remark }],
        });
      }
      case 'stop':
        this.o.voice?.drop(m.id);
        this.taken = 0;
        if (this.said?.id !== m.id) return;
        this.said = null;
        return this.set({ saying: null, floor: 'you' });
      case 'resume': {
        const s = this.said;
        this.o.voice?.carryOn(m.id);
        if (s?.id !== m.id || !s.held) return;
        s.held = false;
        this.falseAlarms += 1;
        return;
      }
      case 'listen':
        return this.set({ floor: 'you', saying: null });
      case 'hear':
        return this.set({ hearing: m.text });
      case 'mood':
        return this.set({ mood: m.mood, answered: false });
      case 'answer': {
        // Whatever they are saying at this moment is not in it.
        this.taken = this.view.talking ? this.spoken[this.spoken.length - 1]?.from ?? this.count : this.count;
        const turn: Turn = { id: m.id, role: 'candidate', text: m.text };
        const known = this.view.turns.some((t) => t.id === m.id);
        return this.set({
          hearing: '', floor: 'nobody', turns: known ? this.view.turns.map((t) => (t.id === m.id ? turn : t)) : [...this.view.turns, turn],
        });
      }
      case 'noted':
        // It may have ended since that was sent. Then the end is still on its way.
        if (this.noticed.has(m.id) && (this.noticed.get(m.id)!.lasted !== null) === m.over) this.noticed.delete(m.id);
        return;
      case 'over':
        this.ending = { next: m.next, limit: setTimeout(() => this.over(), 9_000) };
        if (!this.said || this.said.played || this.leaving) this.over();
        return;
      case 'trouble':
        if (!m.fatal) return this.note(m.message);
        this.failures += 1;
        if (this.failures > 3) {
          this.line.close();
          this.halt('failed', m.message);
        } else this.line.restart();
        return;
      case 'pong':
        return;
    }
  }

  private opened(m: Extract<FromServer, { t: 'round' }>): void {
    this.live = true;
    this.line.settled();
    const { turns } = this.view;
    const open = m.listening && turns[turns.length - 1]?.role === 'candidate';
    this.set({
      // An answer that was cut short, or taken but never saved, is not given yet. It comes back with all its words.
      turns: open ? turns.slice(0, -1) : turns,
      state: 'live', by: m.by, title: m.title, at: m.at, questions: m.questions, since: Date.now() - m.elapsedMs, limitMs: m.limitMs, floor: m.listening ? 'you' : 'nobody',
      notice: null,
    });
    if (this.typed) this.tell({ t: 'type', ...this.typed });
    else if (m.listening) this.sendRest(m.got);
    else {
      // The question comes first, so whatever they said before it is not an answer.
      this.spoken = [];
      if (this.view.talking) {
        this.spoken.push({ from: this.count, packets: [], silence: null });
        this.tell({ t: 'voice', on: true, n: this.count });
      }
    }
    for (const n of this.noticed.values()) this.tellNotice(n);
    if (this.leaving) this.tell({ t: 'finish' });
  }

  /** What the student said that never arrived. When the server lost count, everything since the question. */
  private sendRest(got: number | null): void {
    for (const s of this.spoken) {
      const skip = Math.max(0, (got ?? 0) - s.from);
      const rest = s.packets.slice(skip);
      if (!rest.length && s.silence !== null) continue;
      this.tell({ t: 'voice', on: true, n: s.from + skip });
      for (const p of rest) this.line.sendSound(p);
      if (s.silence !== null) this.tell({ t: 'voice', on: false, silence: s.silence });
    }
  }

  private note(text: string): void {
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.set({ notice: text });
    this.noticeTimer = setTimeout(() => {
      if (this.view.notice === text) this.set({ notice: null });
    }, 7_000);
  }

  // The interviewer's voice -------------------------------------------------------

  private speaks(id: number, by: Panelist, opens = false): void {
    const s = this.said;
    if (s?.id !== id) return;
    if (opens) s.asking = true;
    if (by !== this.view.by || opens) this.set({ by, ...(s.startedAt === null ? {} : { saying: this.saying(s) }) });
  }

  /** The words on the screen: first what is about the last answer, then the question. */
  private saying(s: Said): NonNullable<RoomView['saying']> {
    if (s.kind !== 'question') return { kind: s.kind, text: s.text, remark: '', asking: true };
    // A follow-up has no approved question in it. What it asks is its last sentence.
    const remark = s.cut === null ? remarkOf(s.text) : remarkOf(s.text, s.text.slice(s.cut));
    const text = s.cut === null ? askOf(s.text, remark) : s.text.slice(s.cut).trim();
    return { kind: s.kind, text, remark, asking: s.cut === null || s.asking || !remark };
  }

  private first(id: number, at: number): void {
    const s = this.said;
    if (s?.id !== id) return;
    if (s.startedAt === null) {
      s.startedAt = at;
      const gap = s.reply && this.lastVoice !== null ? Math.min(600_000, Math.max(0, at - this.lastVoice)) : null;
      this.tell({ t: 'first', id, gap });
    }
    this.set({ floor: 'them', saying: this.saying(s) });
  }

  private played(id: number): void {
    const s = this.said;
    if (s?.id !== id || s.played) return;
    s.played = true;
    if (s.turnId) this.heard = s.turnId;
    this.tell({ t: 'played', id });
    if (this.ending) this.over();
  }

  private over(): void {
    if (!this.ending) return;
    clearTimeout(this.ending.limit);
    const { next } = this.ending;
    this.ending = null;
    this.live = false;
    this.line.close();
    this.set({ state: 'over', next, saying: null, floor: 'nobody', talking: false, notice: null });
  }
}
