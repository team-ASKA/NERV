/** How long a test is, from what is stored about it: 'imu-cet', 'subject:physics' or 'topic:physics.motion'. */
import { paperById, PRACTICE, sizeOf, SUBJECT_NAME, SUBJECT_TEST, type Subject } from './papers.js';

/** Null for practice, which has no clock. */
export function clockOf(what: string): { name: string; questions: number; minutes: number; wrong: number } | null {
  if (what.startsWith('subject:')) return { name: `the ${SUBJECT_NAME[what.slice(8) as Subject] ?? 'subject'} test`, ...SUBJECT_TEST };
  const p = paperById(what);
  return p ? { name: p.name, questions: sizeOf(p), minutes: p.minutes, wrong: p.wrong } : null;
}

export function sizeWords(what: string): string {
  const c = clockOf(what);
  return c ? `Written test, ${c.questions} questions in ${c.minutes} minutes` : `Written test, ${PRACTICE.questions} questions on one topic`;
}
