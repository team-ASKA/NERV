/**
 * What the page needs to know about the interviewers' faces before any of the
 * heavy code is there: which files, whether this device should try, and what a
 * face does at each moment of the talk.
 */

import type { Mood } from '../../shared/mood';
import type { Panelist } from '../../shared/panel';

/** A head, about 4 MB, and a picture of the same head. The number in the name changes with the file: it is kept for a year. */
export const headOf = (who: Panelist): string => `/assets/heads/${who}-1.zip`;
export const photoOf = (who: Panelist): string => `/assets/heads/${who}-1.webp`;

export type Posture = 'idle' | 'active' | 'listening' | 'speaking' | 'thinking';
export type Feeling = 'warm' | 'amused' | 'concerned' | 'surprised' | 'thoughtful';

export interface Moment {
  floor: 'them' | 'you' | 'nobody';
  by: Panelist;
  mood: Mood | null;
}

/** What this person does at this moment. */
export function postureOf(who: Panelist, { floor, by }: Moment): Posture {
  if (floor === 'you') return 'listening';
  if (who !== by) return 'active';
  return floor === 'them' ? 'speaking' : 'thinking';
}

/** How a good teacher looks at somebody who comes across like this. */
const LOOKS: Record<Mood['kind'], Partial<Record<Feeling, number>>> = {
  keen: { warm: 0.6, surprised: 0.35 },
  sure: { warm: 0.4 },
  even: { warm: 0.15 },
  unsure: { warm: 0.55, concerned: 0.15 },
  tense: { warm: 0.7 },
  flat: { warm: 0.35, thoughtful: 0.3 },
};
export function feelingFor(mood: Mood | null): Partial<Record<Feeling, number>> {
  if (!mood) return LOOKS.even;
  const k = 0.5 + 0.5 * mood.trust;
  return Object.fromEntries(Object.entries(LOOKS[mood.kind]).map(([f, v]) => [f, v * k]));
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
