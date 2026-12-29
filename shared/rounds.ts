/** The rounds of an interview, and what the student is told about each. */

/** What a question is about. Every topic belongs to one of these. */
export type Area = 'technical' | 'core' | 'hr';
export const AREAS: readonly Area[] = ['technical', 'core', 'hr'];

/** The names used in the database and in every request. In 'panel' all three people sit at one table and the areas are mixed. */
export type Round = Area | 'panel';

export const ROUNDS: readonly Round[] = [...AREAS, 'panel'];

export interface RoundCopy {
  label: string;
  title: string;
  /** Shown before the round starts. */
  description: string;
}

export const ROUND_COPY: Record<Round, RoundCopy> = {
  technical: {
    label: 'Fundamentals',
    title: 'Fundamentals round',
    description:
      'Spoken questions on Class 12 physics, maths and chemistry, plus mechanical sense and English, at the level sponsorship panels use.',
  },
  core: {
    label: 'Ship & safety',
    title: 'Ship and safety round',
    description:
      'What the job involves: ship types, ranks, seas and ports, watchkeeping and safety, with situations you could face on board.',
  },
  hr: {
    label: 'Personal interview',
    title: 'Personal interview',
    description:
      'The sponsorship panel conversation: why the merchant navy, your family and school, life away from home, and how well you know the career.',
  },
  panel: {
    label: 'Panel interview',
    title: 'Panel interview',
    description:
      'A captain, a chief engineer and a crewing manager at one table. They take turns, and at the end they come back to an answer that was thin.',
  },
};
