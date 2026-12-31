/**
 * What the browser and the server say to each other during an interview.
 *
 * The server runs the conversation. The browser is ears and a mouth: it says
 * when the student starts and stops speaking, sends that sound, and plays what
 * it is sent. Sound goes as binary messages, everything else as JSON.
 *
 * Sound to the browser: one byte with the utterance it belongs to (its number
 * modulo 256), then one ADPCM packet at 24 kHz. Sound to the server: one ADPCM
 * packet at 16 kHz.
 */

import type { Look, Mood, Tone } from './mood.js';
import type { Panelist } from './panel.js';
import type { Purpose } from './plannedTurn.js';
import type { Round } from './rounds.js';
import type { NoticeKind, Seen } from './watch.js';

export type FromBrowser =
  /**
   * Open a round, or carry it on after a lost connection. `heard` is the last
   * question already played in full. `tab` names this page, and `spoken` is how
   * many packets of sound the student has made since it opened. `moods` is false
   * when they do not want the interviewer to notice how they come across.
   */
  | { t: 'start'; round: Round; heard?: string; typed?: boolean; tab?: string; spoken?: number; moods?: boolean }
  /** The student began to speak. `hold` names the utterance the browser paused because of it, `n` is the number of the first packet, `local` means the browser sends words via `heard` instead of raw audio. */
  | { t: 'voice'; on: true; hold?: number; n?: number; local?: boolean }
  /** Words recognised on the browser itself (Web Speech API) for a `local` stretch. */
  | { t: 'heard'; text: string; final: boolean }
  /** They stopped, this many milliseconds ago. */
  | { t: 'voice'; on: false; silence: number }
  /**
   * How they sounded and looked while speaking, since the last of these. A few
   * averages, worked out on their own device. Sent just before they stop, and
   * every few seconds while they go on.
   */
  | { t: 'signs'; tone: Tone | null; face: Look | null }
  | { t: 'type'; id: string; text: string }
  /** The first sound of an utterance came out, this long after the student's last word. */
  | { t: 'first'; id: number; gap: number | null }
  /** Played to the end. */
  | { t: 'played'; id: number }
  | { t: 'repeat' }
  /** End the round now, keeping what was said. */
  | { t: 'finish' }
  /**
   * The fair play check noticed something `ago` milliseconds ago. `lasted` is
   * null while it goes on. The same id again says how long it was in the end.
   */
  | { t: 'notice'; id: string; kind: Exclude<NoticeKind, 'away'>; ago: number; lasted: number | null }
  /** What the camera check saw since the last of these. */
  | ({ t: 'seen' } & Seen)
  | { t: 'ping' };

export type SayKind = 'question' | 'repeat' | 'nudge' | 'closing' | 'filler';

export type FromServer =
  /** `got` is the number of the next packet of sound the server needs, or null when it does not know. */
  | { t: 'round'; round: Round; title: string; elapsedMs: number; limitMs: number; questions: number; at: number; listening: boolean; got: number | null; /** Whose question is open, or who will ask the first. */ by: Panelist }
  /** A new utterance. `reply` means it answers the student, so if they were not finished they may take the floor back. */
  | { t: 'say'; id: number; kind: SayKind; reply: boolean }
  /** `ask`: this is the question. Whatever came before it was about the last answer. */
  | { t: 'text'; id: number; text: string; ask?: true }
  /** No recording for these words: the browser reads them with its own voice, at this pace. */
  | { t: 'voiceless'; id: number; text: string; pace?: number; by?: Panelist }
  /** From here on in this utterance somebody else at the table is speaking. Comes in order with the sound. */
  | { t: 'by'; id: number; by: Panelist; /** What is said about the last answer is over. */ opens?: true }
  /** Nothing more is coming for this utterance. */
  | { t: 'end'; id: number }
  /** The question is on the record. */
  | { t: 'asked'; id: number; turnId: string; text: string; /** The part of it that is about the answer before. */ remark: string; at: number; followUp: boolean; purpose?: Purpose; by: Panelist }
  /** The student was not finished: drop the rest of this utterance and listen. */
  | { t: 'stop'; id: number }
  /** It was only a cough: carry on. */
  | { t: 'resume'; id: number }
  | { t: 'listen' }
  /** The words heard so far. */
  | { t: 'hear'; text: string }
  /** How the answer comes across so far. The last one before the reply is exactly what the interviewer was told. */
  | { t: 'mood'; mood: Mood }
  /** Taken as the answer. The same id again replaces it. */
  | { t: 'answer'; id: string; text: string }
  | { t: 'over'; round: Round; next: Round | null }
  /** A notice is on the record. `over` when its end is, too. */
  | { t: 'noted'; id: string; over: boolean }
  | { t: 'trouble'; message: string; fatal: boolean }
  | { t: 'pong' };

/** Dictation on the practice page: the browser sends only `voice` and `ping`. */
export type FromDictation =
  | { t: 'ready' }
  /** `done` once the student has paused and these are the final words of that stretch. */
  | { t: 'words'; text: string; done: boolean }
  | { t: 'trouble'; message: string; fatal: boolean }
  | { t: 'pong' };

/** Why the server closed the connection. */
export const CLOSE = { takenOver: 4409, refused: 4403, finished: 4410, busy: 4429, bad: 4400 } as const;

/** After it starts to speak, how long the interviewer will still give the floor back. */
export const YIELD_MS = 800;
