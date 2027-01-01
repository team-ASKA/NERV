/**
 * The written tests: IMU-CET, and the tests companies hold of their own.
 *
 * IMU says that there are 200 questions in three hours, a quarter mark off for
 * a wrong answer, and which subjects are asked. It does not publish how many
 * come from each. So the numbers for each subject are what coaching sites
 * report, and an institute can choose the other version. Read
 * docs/research/imu-cet.md before changing anything here.
 */

export type Subject = 'physics' | 'maths' | 'chemistry' | 'english' | 'gk' | 'aptitude';
export const SUBJECTS: readonly Subject[] = ['physics', 'maths', 'chemistry', 'english', 'gk', 'aptitude'];
export const SUBJECT_NAME: Record<Subject, string> = {
  physics: 'Physics', maths: 'Mathematics', chemistry: 'Chemistry', english: 'English', gk: 'General knowledge', aptitude: 'Aptitude',
};

export interface PaperSection {
  subject: Subject;
  minutes: number;
}

export interface Paper {
  id: string;
  name: string;
  /** For which company, when it is not for IMU-CET. */
  company?: string;
  counts: Partial<Record<Subject, number>>;
  minutes: number;
  /** Optional per-subject recommended/sectional time budgets (e.g. Great Eastern 5-part clock). */
  sections?: readonly PaperSection[];
  /** Taken off for a wrong answer. A right one is worth 1. */
  wrong: number;
  basis: 'official' | 'reported' | 'ours';
  /** What is known and what is not, for the student. */
  note: string;
}

export const PAPERS: readonly Paper[] = [
  {
    id: 'imu-cet', name: 'IMU-CET, full paper', minutes: 180, wrong: 0.25, basis: 'reported',
    counts: { physics: 50, maths: 50, chemistry: 25, english: 25, gk: 25, aptitude: 25 },
    note: '200 questions in three hours, and 0.25 off for a wrong answer. IMU does not publish how many questions come from each subject: these numbers are what coaching sites report. The pattern for 2027 has not been announced.',
  },
  {
    id: 'imu-cet-b', name: 'IMU-CET, more English and aptitude', minutes: 180, wrong: 0.25, basis: 'reported',
    counts: { physics: 50, maths: 50, chemistry: 20, english: 40, gk: 20, aptitude: 20 },
    note: 'The other split that is reported: 40 questions on English, and 40 on aptitude and general knowledge together. Practise both, so that neither is a surprise.',
  },
  {
    id: 'imu-cet-half', name: 'Half paper', minutes: 90, wrong: 0.25, basis: 'ours',
    counts: { physics: 25, maths: 25, chemistry: 13, english: 13, gk: 12, aptitude: 12 },
    note: 'Half of the full paper, at the same speed. Good for a weekday.',
  },
  {
    id: 'synergy', name: 'Synergy style test', company: 'synergy', minutes: 180, wrong: 0.25, basis: 'official',
    counts: { physics: 34, maths: 33, chemistry: 33, english: 34, gk: 33, aptitude: 33 },
    note: 'The company says: 200 questions in 180 minutes, half on physics, chemistry and maths, half on English and aptitude, and 0.25 off for a wrong answer. The numbers inside each half are ours.',
  },
  {
    id: 'msc', name: 'MSC style test', company: 'msc', minutes: 90, wrong: 0, basis: 'reported',
    counts: { english: 15, maths: 12, physics: 8, chemistry: 5, gk: 10 },
    note: 'The company says: an hour and a half on English, maths, physics, chemistry and general knowledge. The number of questions is reported by candidates. Nothing is known about marks taken off.',
  },
  {
    id: 'great-eastern', name: 'Great Eastern style test', company: 'great-eastern', minutes: 125, wrong: 0, basis: 'reported',
    counts: { aptitude: 24, maths: 20, chemistry: 18, english: 25, physics: 15 },
    sections: [
      { subject: 'aptitude', minutes: 35 },
      { subject: 'maths', minutes: 30 },
      { subject: 'chemistry', minutes: 15 },
      { subject: 'english', minutes: 25 },
      { subject: 'physics', minutes: 15 },
    ],
    note: 'Candidates report five parts, each with a clock of its own: logic 35 minutes, maths 30, chemistry 15, English 25, physics 15. Sectional pacing timers guide each part alongside the overall clock.',
  },
  {
    id: 'fleet', name: 'Fleet Management style test', company: 'fleet', minutes: 30, wrong: 0.5, basis: 'reported',
    counts: { physics: 12, maths: 13, chemistry: 5, english: 10, aptitude: 10 },
    note: 'Candidates report 50 questions in 30 minutes and half a mark off for a wrong answer. The split is ours. It is a test of speed: leave what you do not know.',
  },
  {
    id: 'imu-cet-sprint', name: 'IMU-CET 60-min Speed Sprint', minutes: 60, wrong: 0.25, basis: 'ours',
    counts: { physics: 20, maths: 20, chemistry: 10, english: 10, gk: 10, aptitude: 10 },
    note: '80 questions across all six subjects in one hour, with 0.25 off for a wrong answer. Faster than exam pace to sharpen time management.',
  },
  {
    id: 'anglo-eastern', name: 'Anglo-Eastern style test', company: 'anglo-eastern', minutes: 120, wrong: 0.25, basis: 'reported',
    counts: { physics: 25, maths: 25, chemistry: 15, english: 15, gk: 10, aptitude: 10 },
    sections: [
      { subject: 'physics', minutes: 30 },
      { subject: 'maths', minutes: 30 },
      { subject: 'chemistry', minutes: 15 },
      { subject: 'english', minutes: 20 },
      { subject: 'gk', minutes: 10 },
      { subject: 'aptitude', minutes: 15 },
    ],
    note: 'Candidates report 100 Class 12 questions in two hours across PCM, English, general knowledge and aptitude, with negative marking. Sectional pace budgets are shown per subject.',
  },
  {
    id: 'bsm-torm-pcm', name: 'BSM / TORM Technical-PCM Mock', minutes: 90, wrong: 0.25, basis: 'ours',
    counts: { physics: 35, maths: 35, chemistry: 15, aptitude: 15 },
    note: '100 questions in 90 minutes focused on physics, mathematics, chemistry and quantitative reasoning, built for technical sponsorship screening.',
  },
  {
    id: 'maritime-gk-aptitude', name: 'Maritime GK & Aptitude Drill', minutes: 45, wrong: 0.25, basis: 'ours',
    counts: { gk: 25, aptitude: 20, english: 15 },
    note: '60 questions in 45 minutes covering Indian ports, world straits, IMO conventions, verbal ability and logical reasoning.',
  },
  {
    id: 'pcm-intensive', name: 'Full PCM Intensive Paper', minutes: 120, wrong: 0.25, basis: 'ours',
    counts: { physics: 50, maths: 50, chemistry: 25 },
    note: 'The full 125-question IMU-CET physics, mathematics and chemistry load in two hours, designed to build stamina on the heaviest scoring half of the paper.',
  },
];
export const paperById = (id: string | null | undefined): Paper | undefined => PAPERS.find((p) => p.id === id);
export const sizeOf = (p: Pick<Paper, 'counts'>): number => Object.values(p.counts).reduce((a, b) => a + b, 0);

/** A test of one subject: as many questions and as much time as in half a paper, or a little less. */
export const SUBJECT_TEST = { questions: 25, minutes: 24, wrong: 0.25 };
/** Practice on one topic: no clock, and the solution after each answer. */
export const PRACTICE = { questions: 10 };
