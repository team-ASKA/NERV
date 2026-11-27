/**
 * Candidate-specific vocabulary for speech-to-text: the skills and project
 * names on their resume, so "RateGuard" or "Kubernetes" are transcribed as
 * written instead of as near-homophones.
 */

import type { ResumeContext } from '../types/interview';

/** "RateGuard - Distributed rate limiter…" → "RateGuard". */
function leadingName(entry: string): string {
  // Separators: ' - ', ' : ', ' | ', em/en dashes, commas, '('. Written as
  // alternations so Tailwind's class scanner does not read a bracket class here.
  return entry.split(/\s(?:-|:|\||—|–)\s|,|\(/)[0]?.trim() ?? '';
}

export function vocabularyFromResume(resume: ResumeContext | null | undefined): string[] {
  if (!resume) return [];
  const terms = [
    ...resume.skills,
    ...resume.projects.map(leadingName),
    ...resume.experience.map((e) => leadingName(e.split(',').slice(1).join(',')) || ''),
  ];
  return terms.map((t) => t.trim()).filter((t) => t.length > 1 && t.length <= 40 && t.split(/\s+/).length <= 4);
}
