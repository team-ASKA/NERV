import { describe, expect, it } from 'vitest';
import { acrossOf, stepsOf, type Step } from './across';
import type { MoodKind } from './mood';
import type { Purpose } from './plannedTurn';

const step = (kind: MoodKind, then: Purpose | null = null): Step => ({ kind, energy: 0, sureness: 0, calm: 0, why: [], then });
const answer = (mark: number | null, ...kinds: MoodKind[]) => ({ mark, steps: kinds.map((k) => step(k)) });
const mood = (kind: MoodKind) => ({ kind, trust: 0.6, energy: 0.1, sureness: 0.2, calm: 0.3, why: ['smile' as const] });

describe('the steps of one question', () => {
  it('say how each answer came across and what the interviewer did next', () => {
    expect(stepsOf([
      { role: 'interviewer', purpose: null }, { role: 'candidate', mood: mood('unsure') },
      { role: 'interviewer', purpose: 'hint' }, { role: 'candidate', mood: mood('sure') },
    ])).toEqual([
      { kind: 'unsure', energy: 0.1, sureness: 0.2, calm: 0.3, why: ['smile'], then: 'hint' },
      { kind: 'sure', energy: 0.1, sureness: 0.2, calm: 0.3, why: ['smile'], then: null },
    ]);
    expect(stepsOf([{ role: 'interviewer' }, { role: 'candidate', mood: null }, { role: 'candidate' }])).toEqual([]);
  });
});

describe('what stands out in an interview', () => {
  it('is nothing at all when nothing was read', () => {
    expect(acrossOf([])).toBeNull();
    expect(acrossOf([{ mark: 3, steps: [] }])).toBeNull();
  });

  it('is an answer that was right without sounding like it, and one that was wrong and sounded sure', () => {
    const a = acrossOf([answer(4, 'unsure'), answer(0, 'sure'), answer(1, 'keen'), answer(3, 'tense'), answer(2, 'unsure'), answer(2, 'sure'), answer(null, 'sure')])!;
    expect(a.findings).toContainEqual({ type: 'doubted', answers: [0, 3] });
    expect(a.findings).toContainEqual({ type: 'bold', answers: [1, 2] });
    // What is wrong and sounds right comes first: at sea that is the one that matters.
    expect(a.findings[0]!.type).toBe('bold');
    expect(a.times).toEqual({ unsure: 2, sure: 3, keen: 1, tense: 1 });
  });

  it('goes by how they came across before the interviewer helped', () => {
    const a = acrossOf([{ mark: 3, steps: [step('unsure', 'hint'), step('sure')] }, { mark: 1, steps: [step('unsure', 'hint'), step('sure')] }])!;
    expect(a.findings).toEqual([{ type: 'doubted', answers: [0] }]);
  });

  it('names what they were keen on, unless they had it wrong', () => {
    expect(acrossOf([answer(3, 'keen'), answer(1, 'even', 'keen'), answer(2, 'even', 'keen')])!.findings).toEqual([{ type: 'keen', answers: [0, 2] }]);
  });

  it('sees nerves that went away, and does not see them where they came back', () => {
    const settled = (kinds: MoodKind[]) => acrossOf(kinds.map((k) => answer(2, k)))!.findings.filter((f) => f.type === 'settled');
    expect(settled(['tense', 'even', 'even'])).toEqual([{ type: 'settled', from: 1 }]);
    expect(settled(['even', 'tense', 'even', 'even', 'even'])).toEqual([{ type: 'settled', from: 2 }]);
    expect(settled(['tense', 'even', 'tense', 'even', 'even'])).toEqual([]);
    expect(settled(['tense', 'even'])).toEqual([]);
    // Nervous in the middle is something else.
    expect(settled(['even', 'even', 'tense', 'even', 'even', 'even'])).toEqual([]);
  });
});
