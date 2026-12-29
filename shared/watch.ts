/**
 * The fair play check: what can be noticed while a round is running, and what
 * of it a teacher should look at.
 *
 * It decides nothing. A notice is a plain fact, such as "left the page, 12
 * seconds". The student is told at that moment and later reads the same list as
 * the teacher, no mark changes because of it, and nobody is called a cheat.
 *
 * The camera picture is looked at on the student's own device and goes nowhere
 * (src/watch). Only these facts reach the server.
 */

import type { SessionKind } from './learning.js';
import type { Round } from './rounds.js';

/** What an institute chose: nothing, only the page, the camera in full interviews as well, or the camera always. */
export const FAIR_PLAY = ['off', 'page', 'mocks', 'all'] as const;
export type FairPlay = (typeof FAIR_PLAY)[number];

/** What one interview is watched by. Fixed when it is made, so a new setting never changes one that is under way. */
export type WatchLevel = 'page' | 'camera';

export function watchLevel(setting: FairPlay, kind: SessionKind): WatchLevel | null {
  if (setting === 'off') return null;
  return setting === 'all' || (setting === 'mocks' && (kind === 'mock' || kind === 'panel')) ? 'camera' : 'page';
}

/** What the page and the camera check on the student's device can report. */
export const SEEN_THERE = ['left', 'window', 'pasted', 'company', 'absent', 'aside', 'blind'] as const;
/** `away` is the server's own: the page was closed in the middle of a round and opened again. */
export type NoticeKind = (typeof SEEN_THERE)[number] | 'away';

export interface Notice {
  kind: NoticeKind;
  round: Round;
  /** Which question was open, counted from 1. */
  question: number | null;
  /** Milliseconds into the round. */
  at: number;
  seconds: number;
}

/** What the camera check saw over a round, in milliseconds. */
export interface Seen {
  /** `failed` when it could not run on that device. */
  camera: 'on' | 'off' | 'failed';
  watched: number;
  /** Their face was in the picture. */
  seen: number;
  /** They were turned to the screen. */
  faced: number;
}

export const NOTICE_LABEL: Record<NoticeKind, string> = {
  left: 'Left the page',
  away: 'Closed the page and came back',
  window: 'Another window in front',
  pasted: 'Pasted an answer',
  company: 'Someone else in the picture',
  absent: 'Face not in the picture',
  aside: 'Looked away from the screen',
  blind: 'Camera off, covered or too dark',
};
/** The order they are listed in: what says most comes first. */
const ORDER = Object.keys(NOTICE_LABEL) as NoticeKind[];

/** A page that was gone for less than half a second was a slip of the finger. */
export const counts = (n: Pick<Notice, 'kind' | 'seconds'>): boolean => n.kind !== 'left' || n.seconds > 0;

export interface NoticeTotal {
  kind: NoticeKind;
  times: number;
  seconds: number;
  /** Where it happened, each question once. */
  places: Array<{ round: Round; question: number }>;
}

export function totals(notices: readonly Notice[]): NoticeTotal[] {
  const by = new Map<NoticeKind, NoticeTotal>();
  for (const n of notices) {
    if (!counts(n)) continue;
    const t = by.get(n.kind) ?? { kind: n.kind, times: 0, seconds: 0, places: [] };
    by.set(n.kind, t);
    t.times += 1;
    t.seconds += n.seconds;
    const { round, question } = n;
    if (question !== null && !t.places.some((p) => p.round === round && p.question === question)) t.places.push({ round, question });
  }
  return ORDER.flatMap((k) => by.get(k) ?? []);
}

/**
 * From here on a teacher should ask about it. People glance at the clock, a
 * message pops up, somebody walks past: once is nothing. A second person who
 * stays, text from somewhere else, or a habit is something.
 */
const ENOUGH: Record<NoticeKind, { times: number; seconds: number }> = {
  left: { times: 2, seconds: 10 },
  away: { times: 2, seconds: 60 },
  window: { times: 3, seconds: 20 },
  pasted: { times: 1, seconds: Infinity },
  company: { times: 2, seconds: 5 },
  absent: { times: 4, seconds: 30 },
  aside: { times: 5, seconds: 45 },
  blind: { times: Infinity, seconds: 60 },
};

/** The kinds that are worth a look, strongest first. Empty for nearly every honest interview. */
export const worthALook = (notices: readonly Notice[]): NoticeKind[] =>
  totals(notices).filter((t) => t.times >= ENOUGH[t.kind].times || t.seconds >= ENOUGH[t.kind].seconds).map((t) => t.kind);

/** Several rounds as one. */
export function together(rounds: readonly Seen[]): Seen {
  const sum = (key: 'watched' | 'seen' | 'faced') => rounds.reduce((n, r) => n + r[key], 0);
  const camera = rounds.some((r) => r.camera === 'on') ? 'on' : rounds.some((r) => r.camera === 'failed') ? 'failed' : 'off';
  return { camera, watched: sum('watched'), seen: sum('seen'), faced: sum('faced') };
}
