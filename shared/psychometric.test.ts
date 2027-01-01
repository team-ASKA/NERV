import { describe, expect, it } from 'vitest';
import { companyById } from './companies.js';
import { paperById } from './cet/papers.js';
import { CURATED_DRIVES } from './drives.js';
import { countWords, ESSAY_PROMPTS, rubricGradeEssay } from './essays.js';
import { MARITIME_TRAITS, PF_QUESTIONS, score16pf, scoreSjt, SJT_SCENARIOS } from './psychometric.js';

describe('psychometric 16PF & SJT scoring', () => {
  it('has 48 balanced 16PF questions across all 8 maritime traits plus validity checks', () => {
    expect(MARITIME_TRAITS).toHaveLength(8);
    expect(PF_QUESTIONS).toHaveLength(48);
    const ids = new Set(PF_QUESTIONS.map((q) => q.id));
    expect(ids.size).toBe(48);
    const traitItems = PF_QUESTIONS.filter((q) => Boolean(q.trait));
    expect(traitItems.length).toBeGreaterThanOrEqual(40);
    const desirability = PF_QUESTIONS.filter((q) => Boolean(q.desirability));
    expect(desirability).toHaveLength(4);
  });

  it('flags faking-good when every desirability item is answered at the extreme', () => {
    const answers: Record<string, number> = {};
    for (const q of PF_QUESTIONS) {
      if (q.desirability) answers[q.id] = q.reverse ? 1 : 5;
      else answers[q.id] = q.reverse ? 2 : 4;
    }
    const r = score16pf(answers);
    expect(r.desirabilityFlag).toBe(true);
    expect(r.traits).toHaveLength(8);
    expect(r.consistency).toBeGreaterThanOrEqual(70);
    for (const t of r.traits) {
      expect(t.sten).toBeGreaterThanOrEqual(1);
      expect(t.sten).toBeLessThanOrEqual(10);
    }
  });

  it('detects contradictory answers on consistency pairs', () => {
    const answers: Record<string, number> = {};
    for (const q of PF_QUESTIONS) {
      if (q.desirability) answers[q.id] = 3;
      else answers[q.id] = 5; // answering 5 on both paired opposite statements creates contradiction
    }
    const r = score16pf(answers);
    expect(r.consistency).toBeLessThan(65);
    expect(r.desirabilityFlag).toBe(false);
  });

  it('scores SJT accurately across all 12 shipboard scenarios', () => {
    expect(SJT_SCENARIOS).toHaveLength(12);
    const perfect: Record<string, 'a' | 'b' | 'c' | 'd'> = {};
    const worst: Record<string, 'a' | 'b' | 'c' | 'd'> = {};
    for (const s of SJT_SCENARIOS) {
      const bestOpt = [...s.options].sort((x, y) => y.points - x.points)[0]!;
      const badOpt = [...s.options].sort((x, y) => x.points - y.points)[0]!;
      perfect[s.id] = bestOpt.id;
      worst[s.id] = badOpt.id;
    }
    const hi = scoreSjt(perfect);
    const lo = scoreSjt(worst);
    expect(hi.overall).toBe(100);
    expect(hi.unsafeCount).toBe(0);
    expect(lo.overall).toBeLessThan(25);
    expect(lo.unsafeCount).toBeGreaterThan(0);
  });
});

describe('300-word essay prompts & fallback rubric grader', () => {
  it('provides 15 maritime essay prompts and grades structured essays above thin/cliche ones', () => {
    expect(ESSAY_PROMPTS.length).toBeGreaterThanOrEqual(15);
    const prompt = ESSAY_PROMPTS[0]!;
    const strong = [
      'Joining the Merchant Navy appeals to me because it combines practical engineering, disciplined seamanship, and global responsibility. Over ninety percent of international trade moves by sea, and officers aboard modern vessels keep supply chains running safely across challenging oceans.',
      'During school and hostel life, I learnt to live with teammates from different states, follow strict routines, and stay calm when schedules changed unexpectedly. Whether captaining a sports team or preparing physics practicals, I saw that clear communication and checklists prevent avoidable mistakes.',
      'I understand that a career at sea involves long contracts away from family, watchkeeping at odd hours, and zero tolerance for shortcuts on safety or COLREGs. My family supports this path fully, and I have spoken with serving officers to understand both the pride and the real hardships of shipboard life.',
      'In the next five years, I aim to complete my Pre-Sea DNS training with top marks, earn my Second Mate Certificate of Competency, and serve reliably as a safety-first deck officer who earns the trust of the Master and crew.',
    ].join('\n\n');
    const weak = 'I have always dreamed of free world travel and easy money as a captain.';

    expect(countWords(strong)).toBeGreaterThan(150);
    const gStrong = rubricGradeEssay(prompt, strong, 600, false);
    const gWeak = rubricGradeEssay(prompt, weak, 20, true);

    expect(gStrong.score).toBeGreaterThan(gWeak.score + 20);
    expect(gWeak.feedback.improvements.some((x) => /paste|money|clich|word/i.test(x))).toBe(true);
  });
});

describe('curated sponsorship drives integrity', () => {
  it('references only valid company rooms and CET papers', () => {
    expect(CURATED_DRIVES.length).toBeGreaterThanOrEqual(15);
    const keys = new Set<string>();
    for (const d of CURATED_DRIVES) {
      expect(keys.has(d.key)).toBe(false);
      keys.add(d.key);
      if (d.roomId) expect(companyById(d.roomId)).toBeDefined();
      if (d.paperId) expect(paperById(d.paperId)).toBeDefined();
      expect(d.applyUrl).toMatch(/^https:\/\//);
    }
  });
});
