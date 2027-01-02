/** How somebody came across, in the words that students and teachers read. */

import type { MoodKind } from '../../shared/mood';
import type { Purpose } from '../../shared/plannedTurn';

export const MOOD_WORD: Record<MoodKind, string> = {
  keen: 'Enthusiastic', sure: 'Confident', even: 'Steady', unsure: 'Unsure', tense: 'Nervous', flat: 'Low energy',
};

/** What the interviewer does with it, said to the student at that moment. Null when it changes nothing. */
export function reaction(kind: MoodKind, purpose: Purpose | null, name: string): string | null {
  if (purpose === 'deeper') return kind === 'keen' ? `${name} wants to hear more about it.` : `${name} asks something harder.`;
  if (purpose === 'hint') return kind === 'tense' ? `${name} slows down and helps.` : `${name} gives you a hint.`;
  if (purpose === 'probe') return kind === 'flat' ? `${name} makes it more concrete.` : `${name} asks once more.`;
  if (purpose === 'clarify') return `${name} clarifies the question.`;
  return { keen: `${name} picks up your energy.`, sure: null, even: null, unsure: `${name} keeps it steady.`, tense: `${name} keeps it calm.`, flat: `${name} makes it more concrete.` }[kind];
}
