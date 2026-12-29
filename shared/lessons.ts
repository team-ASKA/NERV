/**
 * One lesson per topic. The AI writes a first version from the approved
 * marking points; a person can rewrite any part of it, add their own notes and
 * attach links to videos or documents, and approve it.
 */

export interface LessonLink {
  label: string;
  url: string;
}

export interface LessonContent {
  /** The main idea in two or three sentences. */
  idea: string;
  points: string[];
  example: string;
  /** What students usually get wrong. */
  trap: string;
  /** Longer notes in the teacher's own words. Blank lines separate paragraphs. */
  body: string;
  links: LessonLink[];
}

const tidy = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/\s*[\u2014\u2013]\s*/g, ', ').trim().slice(0, max) : '';

/** Null when the parts every lesson needs are missing. */
export function cleanLesson(raw: unknown): LessonContent | null {
  const r = (raw ?? {}) as Partial<Record<keyof LessonContent, unknown>>;
  const points = Array.isArray(r.points) ? r.points.map((p) => tidy(p, 400)).filter(Boolean).slice(0, 8) : [];
  const idea = tidy(r.idea, 1_200);
  if (!idea || points.length < 2) return null;
  const links = Array.isArray(r.links)
    ? (r.links as Array<Partial<LessonLink>>)
        .map((l) => ({ label: tidy(l?.label, 120), url: typeof l?.url === 'string' ? l.url.trim().slice(0, 500) : '' }))
        // Only ordinary web links: never javascript: or data:.
        .filter((l) => /^https:\/\/[^\s<>"']+$/i.test(l.url))
        .map((l) => ({ label: l.label || l.url, url: l.url }))
        .slice(0, 6)
    : [];
  return { idea, points, example: tidy(r.example, 1_200), trap: tidy(r.trap, 800), body: tidy(r.body, 12_000), links };
}
