import { describe, expect, it } from 'vitest';
import { AREAS } from './rounds';
import { COURSES, topicsFor } from './syllabus';

describe('syllabus', () => {
  it('has more topics than the longest round, for every course', () => {
    for (const course of [...COURSES.map((c) => c.id), undefined]) {
      for (const round of AREAS) expect(topicsFor(round, course).length).toBeGreaterThanOrEqual(round === 'technical' ? 9 : 8);
    }
  });

  it('keeps department topics to that department', () => {
    expect(topicsFor('technical', 'dns').map((t) => t.name)).not.toContain('heat engines');
    expect(topicsFor('technical', 'gme').map((t) => t.name)).toContain('heat engines');
    expect(topicsFor('technical', 'gme').map((t) => t.name)).toContain('marine diesel engines');
    expect(topicsFor('technical', 'btech-marine').map((t) => t.name)).not.toContain('marine diesel engines');
    expect(topicsFor('technical', 'eto').map((t) => t.name)).toContain('electrical machines and supply');
  });

  it('gives every factual topic the points a right answer contains', () => {
    for (const round of ['technical', 'core'] as const) {
      for (const t of topicsFor(round, 'gme')) expect(t.key, t.name).toBeTruthy();
    }
  });
});
