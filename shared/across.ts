/**
 * What a report says about how somebody came across (mood.ts): answer by
 * answer, and what stands out when it is put beside the marks. Worked out anew
 * each time, so a mark that a teacher changes is counted as changed.
 */

import type { MoodKind, Sign } from './mood.js';
import type { Purpose, StoredTurn } from './plannedTurn.js';

/** One time they spoke on a question, and what the interviewer did next. */
export interface Step {
  kind: MoodKind;
  energy: number;
  sureness: number;
  calm: number;
  why: Sign[];
  /** Null when the interviewer went on to the next question. */
  then: Purpose | null;
}

/** What stands out. The numbers are places in the list of answers. */
export type Finding =
  /** Right, but it did not sound like it. */
  | { type: 'doubted'; answers: number[] }
  /** It sounded sure and was wrong. On a ship that is the dangerous one. */
  | { type: 'bold'; answers: number[] }
  | { type: 'keen'; answers: number[] }
  /** Nervous at first, and calm from this answer on. */
  | { type: 'settled'; from: number };

export interface Across {
  /** How often each was read. */
  times: Partial<Record<MoodKind, number>>;
  findings: Finding[];
}

/** The steps of one question, from everything that was said on it, in order. */
export function stepsOf(own: ReadonlyArray<Pick<StoredTurn, 'role' | 'mood' | 'purpose'>>): Step[] {
  return own.flatMap((t, i) => {
    if (t.role !== 'candidate' || !t.mood) return [];
    const { kind, energy, sureness, calm, why } = t.mood;
    return [{ kind, energy, sureness, calm, why, then: own[i + 1]?.purpose ?? null }];
  });
}

/** Null when nothing was read in this interview. */
export function acrossOf(answers: ReadonlyArray<{ mark: number | null; steps: readonly Step[] }>): Across | null {
  const times: Across['times'] = {};
  for (const s of answers.flatMap((a) => a.steps)) times[s.kind] = (times[s.kind] ?? 0) + 1;
  if (!Object.keys(times).length) return null;

  // How they came across at first counts. After a hint everybody sounds different.
  const where = (fits: (kind: MoodKind, mark: number) => boolean) =>
    answers.flatMap((a, i) => (a.steps[0] && a.mark !== null && fits(a.steps[0].kind, a.mark) ? [i] : []));
  const doubted = where((kind, mark) => mark >= 3 && (kind === 'unsure' || kind === 'tense'));
  const bold = where((kind, mark) => mark <= 1 && (kind === 'sure' || kind === 'keen'));
  const keen = answers.flatMap((a, i) => (a.steps.some((s) => s.kind === 'keen') && (a.mark ?? 0) >= 2 ? [i] : []));
  const findings: Finding[] = [];
  if (bold.length) findings.push({ type: 'bold', answers: bold });
  if (doubted.length) findings.push({ type: 'doubted', answers: doubted });
  if (keen.length) findings.push({ type: 'keen', answers: keen });
  const nervous = answers.flatMap((a, i) => (a.steps.some((s) => s.kind === 'tense') ? [i] : []));
  const last = nervous[nervous.length - 1];
  // Two answers or more at the end without it, and more of them than before.
  if (last !== undefined && nervous[0]! <= 1 && answers.length - last - 1 >= Math.max(2, last + 1)) findings.push({ type: 'settled', from: last + 1 });
  return { times, findings };
}
