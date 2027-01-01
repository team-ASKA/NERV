import { describe, expect, it } from 'vitest';
import { alike } from './alike';
import { COMPANIES, companyById } from './companies';
import { FORM_FIELDS, cleanForm, fillIn, formText, showBlanks } from './form';
import { SESSION_KINDS, buildPlan, planRounds, recommendKind, retakePlan, roundTitle, topicById, weakest, type PlanInput, type PlanSlot } from './learning';
import { nextMove, plannedSystemPrompt, plannedUserPrompt, type NextMove, type Purpose, type StoredTurn } from './plannedTurn';
import { starterQuestions } from './questionBank';
import { findQuote } from './quote';
import { AREAS } from './rounds';
import { COURSES } from './syllabus';

const bank = starterQuestions();
const form = { town: 'Patna, Bihar', hobby: 'cricket', subject: 'physics', weak: 'chemistry', relative: 'my uncle', sport: 'kabaddi' };
const base: PlanInput = { kind: 'panel', courseId: 'dns', week: 6, bank, mastery: new Map(), lastAsked: new Map(), seed: 1 };

describe('companies', () => {
  it('includes all 23 shipping companies with ten questions each, real topics, and a source for every statement', () => {
    const expectedIds = [
      'anglo-eastern', 'synergy', 'msc', 'great-eastern', 'bsm', 'fleet', 'esm', 'torm', 'pil',
      'goodwood', 'imec', 'maersk', 'mol', 'sci', 'scorpio', 'seven-islands', 'vgroup', 'wallem',
      'xt-group', 'asp', 'berge-bulk', 'eastaway', 'eps',
    ];
    expect(COMPANIES.map((c) => c.id)).toEqual(expectedIds);
    expect(new Set(COMPANIES.map((c) => c.id)).size).toBe(23);
    for (const c of COMPANIES) {
      expect(AREAS.reduce((n, a) => n + c.mix[a], 0), c.id).toBe(SESSION_KINDS.panel.rounds.panel!.main);
      for (const t of c.topics) expect(topicById(t), `${c.id} ${t}`).toBeTruthy();
      expect(c.site).toMatch(/^[a-z.-]+\.[a-z]+$/);
      expect(c.facts.length, c.id).toBeGreaterThan(1);
      expect(c.stages.length, c.id).toBeGreaterThan(0);
      expect(c.interview.length, c.id).toBeGreaterThan(0);
      expect(c.manner.trim().length, c.id).toBeGreaterThan(10);
      for (const f of [...c.facts, ...c.stages, ...c.interview]) expect(['official', 'reported', 'ours']).toContain(f.basis);
      // Nothing that reads like a promise, and no dashes in what a student sees.
      expect([...c.facts, ...c.stages, ...c.interview].map((f) => f.text).join(' ')).not.toMatch(/guarantee|[\u2013\u2014]/i);
    }
  });
  it('tag only questions of companies that exist', () => {
    const ids = new Set([...COMPANIES.map((c) => c.id), 'himt']);
    for (const q of bank) for (const c of q.companies ?? []) expect(ids.has(c), `${c}: ${q.text}`).toBe(true);
    expect(bank.filter((q) => q.companies?.length).length).toBeGreaterThan(40);
  });
});

describe('a company room', () => {
  it('seats three people who ask about their own work, and starts with the person', () => {
    for (const course of COURSES.map((c) => c.id)) {
      for (const company of COMPANIES) {
        const plan = buildPlan({ ...base, courseId: course, company, form, seed: company.id.length });
        expect(planRounds(plan)).toEqual(['panel']);
        const { slots, returns } = plan.rounds.panel!;
        expect(slots).toHaveLength(10);
        expect(returns).toBe(2);
        expect(slots[0]!.topicId).toBe('hr.introduction');
        expect(slots.some((s) => s.topicId === 'hr.knowledge-of-the-company')).toBe(true);
        for (const s of slots) expect(s.by).toBe({ technical: 'chief', core: 'captain', hr: 'hr' }[topicById(s.topicId)!.round]);
        expect(slots.map((s) => s.question).join(' ')).not.toMatch(/[{}]/);
        for (const a of AREAS) expect(slots.filter((s) => topicById(s.topicId)!.round === a)).toHaveLength(company.mix[a]);
        expect(new Set(slots.map((s) => s.questionId)).size).toBe(10);
        expect(plan.company).toBe(company.id);
      }
    }
  });
  it('asks about the student only when there is a form, and marks those questions as personal', () => {
    const many = (f: typeof form | null) => Array.from({ length: 12 }, (_, i) => buildPlan({ ...base, form: f, company: COMPANIES[0], seed: i + 1 }).rounds.panel!.slots).flat();
    const own = many(form).filter((s) => s.personal);
    expect(own.length).toBeGreaterThanOrEqual(12);
    expect(own.some((s) => /Patna|cricket|physics|chemistry|your uncle|kabaddi/.test(s.question))).toBe(true);
    expect(many(null).some((s) => s.personal)).toBe(false);
  });
  it('is the weekly full interview from week 5 on, except where progress is measured', () => {
    const done = ['drill', 'round', 'drill', 'drill', 'round', 'drill'] as const;
    expect([4, 5, 7].map((w) => recommendKind(done, false, w))).toEqual(['mock', 'panel', 'panel']);
    expect(recommendKind([], true, 7)).toBe('mock');
    expect(recommendKind([...done, 'panel'], false, 6)).toBe('drill');
  });
  it('gives everybody the same words in a benchmark, whatever is in their form', () => {
    const mock = (f?: typeof form) => buildPlan({ ...base, kind: 'mock', week: 7, form: f, seed: Math.floor(Math.random() * 1e6) });
    expect(mock(form).rounds).toEqual(mock().rounds);
    expect(mock(form).form).toBeUndefined();
  });
});

const slot = (n: number, by?: PlanSlot['by']): PlanSlot => ({ questionId: `q${n}`, topicId: 't', topic: `Topic ${n}`, question: `Question ${n}?`, key: `Key ${n}`, level: 1, safety: false, reason: 'new', ...(by ? { by } : {}) });
const table = { maxTurns: 9, returns: 2, slots: [slot(0, 'hr'), slot(1, 'chief'), slot(2, 'captain'), slot(3, 'hr')] };
const q = (s: number, purpose?: Purpose): StoredTurn => ({ turnId: `q${s}${purpose ?? ''}`, seq: 0, role: 'interviewer', text: `Question ${s}?`, slot: s, kind: purpose ? 'followup' : 'main', purpose: purpose ?? null });
const GOOD = 'It floats because the ship displaces water equal to its own weight, so upthrust balances it.';
const a = (s: number, text = GOOD): StoredTurn => ({ turnId: `a${s}`, seq: 0, role: 'candidate', text, slot: s, kind: null });

describe('coming back to a thin answer', () => {
  const thin = [q(0), a(0), q(1), a(1, 'I do not know sir'), q(2), a(2, 'Because yes'), q(3), a(3)];
  it('returns to the weakest first, twice at most, and never to the one just discussed', () => {
    const one = nextMove(table, thin);
    expect(one).toMatchObject({ type: 'ask', back: 1 });
    const two = nextMove(table, [...thin, q(1, 'return'), a(1)]);
    expect(two).toEqual({ type: 'ask', slot: 4, mayFollowUp: false, back: 2 });
    expect(nextMove(table, [...thin, q(1, 'return'), a(1), q(2, 'return'), a(2, 'no')])).toEqual({ type: 'round_over' });
  });
  it('remembers an answer that needed help, although it was good in the end', () => {
    expect(nextMove(table, [q(0), a(0), q(1), a(1), q(1, 'probe'), a(1), q(2), a(2), q(3), a(3)])).toMatchObject({ back: 1 });
  });
  it('does not come back without a reason, without time, or in a round that has none of it', () => {
    expect(nextMove(table, [q(0), a(0), q(1), a(1), q(2), a(2), q(3), a(3)])).toEqual({ type: 'round_over' });
    expect(nextMove(table, thin, false)).toEqual({ type: 'round_over' });
    expect(nextMove({ ...table, returns: undefined }, thin)).toEqual({ type: 'round_over' });
  });
  it('repeats a returned question that was never answered', () => {
    expect(nextMove(table, [...thin, q(1, 'return')])).toMatchObject({ type: 'replay' });
  });
});

describe('what each of the three is told', () => {
  const plan = { version: 1 as const, kind: 'panel' as const, week: 6, benchmark: false, style: 'strict' as const, brief: '', company: 'synergy', form, rounds: { panel: table } };
  const ask = (turns: StoredTurn[]) => plannedUserPrompt({ plan, round: 'panel', turns, move: nextMove(table, turns) as Extract<NextMove, { type: 'ask' }> });
  it('speaks as the one who asked, in the manner of the company, without claiming to be from it', () => {
    const text = plannedSystemPrompt('strict', 'captain', 'synergy');
    expect(text).toContain('"Captain Mehra"');
    expect(text).toContain(companyById('synergy')!.manner);
    expect(text).toContain('You do not work for');
    expect(plannedSystemPrompt('standard')).toContain('"Aria"');
    expect(plannedSystemPrompt('standard')).not.toContain('You do not work for');
  });
  it('knows who said what, and what is in the form', () => {
    const text = ask([q(0), a(0), q(1), a(1)]);
    expect(text).toContain('Aria: Question 0?');
    expect(text).toContain('You: Question 1?');
    expect(text).toContain('Patna, Bihar');
    expect(text).not.toContain('Question 2?');
  });
});

describe('the form', () => {
  it('keeps what fits, and nothing that could pass for an instruction or a blank', () => {
    expect(cleanForm({ town: '  Kochi \n Kerala ', hobby: '{town}<b>', caste: 'x', marks: 7 })).toEqual({ town: 'Kochi Kerala', hobby: 'town b' });
    expect(cleanForm('nonsense')).toEqual({});
    expect(cleanForm({ gap: 'x'.repeat(999) }).gap).toHaveLength(200);
    expect(FORM_FIELDS.map((f) => `${f.id} ${f.label}`).join(' ')).not.toMatch(/income|caste|religion|health/i);
  });
  it('fills a question, or leaves it out', () => {
    expect(fillIn('{?relative}Did {relative} tell you?', form)).toEqual({ text: 'Did your uncle tell you?', personal: true });
    expect(fillIn('{?gap}What did you do in your gap?', form)).toBeNull();
    expect(fillIn('{!gap}Any gap?', form)).toEqual({ text: 'Any gap?', personal: false });
    expect(fillIn('{!gap}Any gap?', null)).toBeNull();
    expect(fillIn('What do you know about {company}?', form)).toBeNull();
    expect(fillIn('What do you know about {company}?', null, 'MSC')).toEqual({ text: 'What do you know about MSC?', personal: false });
    expect(showBlanks('{?hobby}Why {hobby}, and why {company}?')).toBe('Why [a hobby you can talk about], and why [the company]?');
    expect(formText(form)).toContain('Where you are from: Patna, Bihar.');
    expect(formText({})).toBe('');
  });
  it('fits every blank in the bank', () => {
    const all = Object.fromEntries(FORM_FIELDS.map((f) => [f.id, 'something']));
    for (const x of bank) if (!x.text.includes('{!')) expect(fillIn(x.text, all, 'MSC')?.text, x.text).not.toMatch(/[{}]/);
  });
});

describe('a second try', () => {
  it('takes the three weakest, unsafe ones first, and asks them in the same words', () => {
    const marks = [{ slot: 0, mark: 3, unsafe: false }, { slot: 1, mark: 2, unsafe: true }, { slot: 2, mark: 0, unsafe: false }, { slot: 3, mark: 1, unsafe: false }, { slot: 4, mark: 2, unsafe: false }, { slot: 5, mark: null, unsafe: false }];
    expect(weakest(marks).map((m) => m.slot)).toEqual([1, 2, 3]);
    expect(weakest([{ mark: 4, unsafe: false }])).toEqual([]);
    const from = buildPlan({ ...base, company: COMPANIES[1], form });
    const slots = from.rounds.panel!.slots.slice(2, 5);
    const plan = retakePlan(from, 'x', slots);
    expect(plan.rounds.panel!.slots.map((s) => [s.question, s.by])).toEqual(slots.map((s) => [s.question, s.by]));
    expect(plan).toMatchObject({ kind: 'retake', of: 'x', company: COMPANIES[1]!.id });
    expect(roundTitle(plan, 'panel', '')).toBe('Second try');
  });
});

describe('the words behind a mark', () => {
  const said = 'Sir, first I would raise the alarm, then I’d call the bridge.\nAnd I would not go in alone.';
  it('are shown only when they were really said', () => {
    expect(findQuote('I would raise the alarm', said)).toBe('I would raise the alarm');
    expect(findQuote('"First, I would RAISE the alarm; then I\'d call the bridge"', said)).toBe('first I would raise the alarm, then I’d call the bridge');
    expect(findQuote('sir ... I would not go in alone', said)).toBe('I would not go in alone');
    expect(findQuote('I would run away at once', said)).toBe('');
    expect(findQuote('the alarm', said)).toBe('');
    expect(findQuote('', said)).toBe('');
    expect(findQuote('Yes.', 'yes')).toBe('yes');
  });
});

it('finds questions that ask the same thing', () => {
  const near = alike('Why does a ship float but a nail sinks?', bank.map((x) => ({ id: x.id, text: x.text })));
  expect(near.length).toBeGreaterThan(0);
  expect(near[0]!.text).toMatch(/float/i);
  expect(alike('zzz qqq', bank)).toEqual([]);
});
