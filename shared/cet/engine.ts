/** Drawing a written test, marking it, and what a student's answers say about each topic. No database here. */

import { SUBJECTS, type Subject } from './papers.js';
import type { Standing } from '../learning.js';

export interface PoolItem {
  id: string;
  topicId: string;
  subject: Subject;
  /** Questions that differ only in their figures share one. */
  family: string;
}
/** How often a student has met a question, and how it went the last time. Null: left blank. */
export interface Met {
  times: number;
  last: boolean | null;
}
type Rand = () => number;

export function shuffle<T>(list: readonly T[], rand: Rand = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Lower is sooner: what was never met first, then what went wrong, then what was met least. */
const turn = (m: Met | undefined, rand: Rand): number => (m ? m.times * 2 + (m.last === true ? 1 : 0) + 1 : 0) + rand();

/**
 * As many questions of one subject as asked for, spread evenly over its topics,
 * no two alike but for their figures. Null when the bank does not have enough.
 */
export function drawSubject(pool: readonly PoolItem[], count: number, met: ReadonlyMap<string, Met>, rand: Rand = Math.random): string[] | null {
  const byTopic = new Map<string, Array<{ q: PoolItem; at: number }>>();
  for (const q of pool) {
    const list = byTopic.get(q.topicId) ?? [];
    list.push({ q, at: turn(met.get(q.id), rand) });
    byTopic.set(q.topicId, list);
  }
  const topics = shuffle([...byTopic.values()], rand);
  for (const list of topics) list.sort((a, b) => a.at - b.at);
  const used = new Set<string>();
  const out: string[] = [];
  let found = true;
  while (out.length < count && found) {
    found = false;
    for (const list of topics) {
      if (out.length >= count) break;
      const i = list.findIndex((x) => !used.has(x.q.family));
      if (i < 0) continue;
      const [pick] = list.splice(i, 1);
      used.add(pick!.q.family);
      out.push(pick!.q.id);
      found = true;
    }
  }
  return out.length < count ? null : shuffle(out, rand);
}

/** A whole paper, one subject after the other as in the real one. Null when it cannot be filled. */
export function drawPaper(pool: readonly PoolItem[], counts: Partial<Record<Subject, number>>, met: ReadonlyMap<string, Met>, rand: Rand = Math.random): string[] | null {
  const out: string[] = [];
  for (const s of SUBJECTS) {
    const n = counts[s] ?? 0;
    if (!n) continue;
    const part = drawSubject(pool.filter((q) => q.subject === s), n, met, rand);
    if (!part) return null;
    out.push(...part);
  }
  return out;
}

/** Whether the bank can fill this paper: each kind of question counts once. */
export function canFill(pool: readonly PoolItem[], counts: Partial<Record<Subject, number>>): boolean {
  return SUBJECTS.every((s) => new Set(pool.filter((q) => q.subject === s).map((q) => q.family)).size >= (counts[s] ?? 0));
}

/** Practice: up to this many, what is new or went wrong first. Other figures of one kind only when nothing else is left. */
export function drawPractice(pool: readonly PoolItem[], count: number, met: ReadonlyMap<string, Met>, rand: Rand = Math.random): string[] {
  const order = pool.map((q) => ({ q, at: turn(met.get(q.id), rand) })).sort((a, b) => a.at - b.at).map((x) => x.q);
  const used = new Set<string>();
  const first = order.filter((q) => !used.has(q.family) && used.add(q.family));
  const taken = new Set(first.slice(0, count));
  const rest = order.filter((q) => !taken.has(q));
  return [...taken, ...rest].slice(0, count).map((q) => q.id);
}

export interface Tally {
  total: number;
  right: number;
  wrong: number;
  blank: number;
}
export interface CetResult extends Tally {
  marks: number;
  /** Of the greatest possible marks, never below 0. */
  percent: number;
  /** What wrong answers took off. */
  lost: number;
  subjects: Array<Tally & { subject: Subject; marks: number }>;
  topics: Array<Tally & { topicId: string }>;
}

const round = (n: number): number => Math.round(n * 100) / 100;

export function mark(items: ReadonlyArray<{ topicId: string; subject: Subject; right: number }>, answers: ReadonlyArray<number | null>, off: number): CetResult {
  const empty = (): Tally => ({ total: 0, right: 0, wrong: 0, blank: 0 });
  const all = empty();
  const subjects = new Map<Subject, Tally>();
  const topics = new Map<string, Tally>();
  items.forEach((q, i) => {
    const a = answers[i] ?? null;
    const how = a === null ? 'blank' : a === q.right ? 'right' : 'wrong';
    if (!subjects.has(q.subject)) subjects.set(q.subject, empty());
    if (!topics.has(q.topicId)) topics.set(q.topicId, empty());
    for (const t of [all, subjects.get(q.subject)!, topics.get(q.topicId)!]) {
      t.total += 1;
      t[how] += 1;
    }
  });
  const marks = round(all.right - all.wrong * off);
  return {
    ...all,
    marks,
    percent: all.total ? Math.max(0, Math.round((marks / all.total) * 100)) : 0,
    lost: round(all.wrong * off),
    subjects: [...subjects].map(([subject, t]) => ({ subject, ...t, marks: round(t.right - t.wrong * off) })),
    topics: [...topics].map(([topicId, t]) => ({ topicId, ...t })),
  };
}

/** Answers on their way to the server: one character each, a dash for a blank. A list of numbers and nulls would have its nulls read as 0. */
export const packAnswers = (answers: ReadonlyArray<number | null>): string => answers.map((a) => (a === null ? '-' : String(a))).join('');
export const readAnswers = (s: string): Array<number | null> => [...s].map((c) => (c === '-' ? null : Number(c)));

/** Where a student stands on a topic: the last answer to each question on it. */
export function topicStanding(right: number, wrong: number): Standing {
  const n = right + wrong;
  if (!n) return 'unseen';
  if (n < 4) return 'early';
  const share = right / n;
  return share < 0.5 ? 'weak' : share < 0.8 ? 'building' : 'strong';
}

/** What to set or start, as it is stored: a paper, one subject, one topic, or old mistakes. */
export type CetWhat = { kind: 'paper'; id: string } | { kind: 'subject'; id: Subject } | { kind: 'topic'; id: string } | { kind: 'mistakes' };
export function readWhat(key: string): CetWhat | null {
  if (key === 'mistakes') return { kind: 'mistakes' };
  const [kind, id = ''] = key.split(':');
  if (!id) return { kind: 'paper', id: key };
  if (kind === 'subject' && (SUBJECTS as readonly string[]).includes(id)) return { kind, id: id as Subject };
  return kind === 'topic' ? { kind, id } : null;
}
