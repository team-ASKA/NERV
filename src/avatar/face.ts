/**
 * What the page needs to know about the interviewers' faces before any of the
 * heavy code is there: which files, whether this device should try, and what a
 * face does at each moment of the talk.
 */

import type { Mood } from '../../shared/mood';
import type { Panelist } from '../../shared/panel';
import type { Purpose } from '../../shared/plannedTurn';

/** A head, about 4 MB, and a picture of the same head. The number in the name changes with the file: it is kept for a year. */
export const headOf = (who: Panelist): string => `/assets/heads/${who}-1.zip`;
export const photoOf = (who: Panelist): string => `/assets/heads/${who}-1.webp`;

export type Posture = 'idle' | 'active' | 'listening' | 'speaking' | 'thinking';
export type Feeling = 'warm' | 'amused' | 'concerned' | 'surprised' | 'thoughtful';

export interface Moment {
  floor: 'them' | 'you' | 'nobody';
  by: Panelist;
  mood: Mood | null;
  /** The microphone hears the student speaking right now. */
  talking?: boolean;
  /** Why the interviewer stayed on the subject, when they did. */
  purpose?: Purpose | null;
}

/** What this person does at this moment. */
export function postureOf(who: Panelist, { floor, by }: Moment): Posture {
  if (floor === 'you') return 'listening';
  if (who !== by) return 'active';
  return floor === 'them' ? 'speaking' : 'thinking';
}

/** How a good teacher looks at somebody who comes across like this. */
const LOOKS: Record<Mood['kind'], Partial<Record<Feeling, number>>> = {
  keen: { warm: 0.72, amused: 0.28, surprised: 0.34 },
  sure: { warm: 0.52, amused: 0.16 },
  even: { warm: 0.30 },
  unsure: { warm: 0.65, concerned: 0.22 },
  tense: { warm: 0.80 },
  flat: { warm: 0.45, thoughtful: 0.34 },
};
export function feelingFor(mood: Mood | null): Partial<Record<Feeling, number>> {
  if (!mood) return LOOKS.even;
  const k = 0.5 + 0.5 * mood.trust;
  return Object.fromEntries(Object.entries(LOOKS[mood.kind]).map(([f, v]) => [f, v * k]));
}

/** Subtle resting character for each panelist so the three faces feel like three people. */
const CHARACTER: Record<Panelist, Partial<Record<Feeling, number>>> = {
  hr: { warm: 0.12, amused: 0.08 },
  chief: { thoughtful: 0.10, warm: 0.06 },
  captain: { warm: 0.06, thoughtful: 0.08 },
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Full expression blend for one panelist at this moment: conversational mood,
 * posture (thinking, actively listening, speaking), panelist character, and
 * live vocal prosody blended together instead of replacing one another.
 */
export function expressionFor(
  who: Panelist,
  moment: Moment,
  tone: Partial<Record<Feeling, number>> = {},
): Partial<Record<Feeling, number>> {
  const posture = postureOf(who, moment);
  const out: Partial<Record<Feeling, number>> = { ...feelingFor(moment.mood) };
  const add = (f: Feeling, amount: number) => {
    out[f] = clamp01((out[f] ?? 0) + amount);
  };
  for (const [f, v] of Object.entries(CHARACTER[who]) as Array<[Feeling, number]>) add(f, v);
  if (posture === 'thinking') add('thoughtful', 0.42);
  if (posture === 'listening' && moment.talking) {
    add('warm', 0.18);
    add('thoughtful', 0.12);
  }
  if (moment.purpose === 'deeper') {
    add('surprised', 0.14);
    add('warm', 0.10);
  } else if (moment.purpose === 'hint') {
    add('warm', 0.18);
  } else if (moment.purpose === 'probe') {
    add('thoughtful', 0.20);
  }
  if (posture === 'speaking') {
    const keys = new Set([...Object.keys(out), ...Object.keys(tone)] as Feeling[]);
    for (const f of keys) {
      const base = (out[f] ?? 0) * 0.55;
      const voice = tone[f] ?? 0;
      out[f] = clamp01(Math.max(base, voice) + Math.min(base, voice) * 0.35);
    }
  }
  return out;
}

/** False where a moving face would do harm: they asked for less movement or less data, or the device cannot draw it. */
export function facesMove(): boolean {
  if (typeof document === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? '') || (nav.deviceMemory ?? 8) < 3) return false;
  try {
    // Without a graphics chip every picture would be worked out by the processor, which the voice needs.
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}
