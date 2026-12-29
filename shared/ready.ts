/**
 * Who is ready for a real sponsorship interview, who is on the way, and who is
 * stuck. Fixed rules on marks that are already there, no guess by a model: a
 * teacher can check each one, and is told which of them is still missing.
 *
 * It says how practice here is going. It does not say that a company will
 * choose somebody. The numbers are ours, set without knowing how marks here
 * relate to real selections: move them once there are results to compare with.
 */

export type ReadyState = 'ready' | 'on_the_way' | 'stuck' | 'early';
/** What still stands between a student and 'ready'. */
export type Missing = 'unsafe' | 'safety_topics' | 'average' | 'full' | 'full_low' | 'more';

export interface ReadyInput {
  /** Results of interviews in percent, oldest first; the last ten are enough. */
  recent: readonly number[];
  /** Interviews with a result, all of them. */
  scored: number;
  /** Results of full mocks and company rooms, oldest first; the last two are enough. */
  full: readonly number[];
  /** Topics whose latest answer was unsafe. */
  unsafe: number;
  /** Safety topics that need work. */
  weakSafety: number;
}

export interface Ready {
  state: ReadyState;
  missing: Missing[];
  /** Average of the last five less that of the five before, when there are ten. */
  change: number | null;
}

export const READY = {
  /** Fewer interviews with a result than this say nothing. */
  early: 3,
  /** Enough practice to be called ready. */
  enough: 10,
  average: 65,
  full: 65,
  /** Below this after `early` twice over, somebody needs help and not only more practice. */
  low: 45,
  /** Less gained than this over ten interviews, while still below `average`, is standing still. */
  gain: 3,
} as const;

const mean = (xs: readonly number[]) => xs.reduce((n, x) => n + x, 0) / xs.length;

export function readiness(r: ReadyInput): Ready {
  const last = r.recent.slice(-5);
  const before = r.recent.slice(-10, -5);
  // Rounded, as everybody sees it: 65 on the page is 65 here.
  const average = last.length ? Math.round(mean(last)) : 0;
  const change = before.length === 5 ? Math.round(average - mean(before)) : null;
  const missing: Missing[] = [];
  if (r.unsafe > 0) missing.push('unsafe');
  if (r.weakSafety > 0) missing.push('safety_topics');
  if (average < READY.average) missing.push('average');
  if (r.full.length < 2) missing.push('full');
  else if (Math.round(mean(r.full.slice(-2))) < READY.full) missing.push('full_low');
  if (r.scored < READY.enough) missing.push('more');
  const state: ReadyState =
    r.scored < READY.early ? 'early'
    : !missing.length ? 'ready'
    : r.scored >= READY.early * 2 && (average < READY.low || (change !== null && change < READY.gain && average < READY.average)) ? 'stuck'
    : 'on_the_way';
  return { state, missing, change };
}
