/**
 * The learning record: what a mark does to a student's standing on a topic, and
 * how the next session is chosen from it.
 *
 * Everything here is pure and replayable. Mastery is never edited in place: it
 * is recomputed from the list of marks, so a teacher's correction, a retried
 * report or a late practice answer all give the same result as if they had
 * arrived in order. No model decides any of this. The learning agent may suggest
 * a topic for the next session, and it is one voice among the others.
 *
 * Same constraints as the rest of `shared/`: no dependencies, no Node, no DOM.
 */

import { companyById, companyKey, type Company } from './companies.js';
import { fillIn, type Form } from './form.js';
import { ASKS, type Panelist } from './panel.js';
import { AREAS, type Area, type Round } from './rounds.js';
import { ROUND_TOPICS, courseById, type Topic } from './syllabus.js';
import { topicId } from './topicId.js';

export { topicId };

const DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------

export interface TopicRef {
  id: string;
  name: string;
  round: Area;
  safety: boolean;
  topic: Topic;
}

const SAFETY = new Set([
  'fire on board',
  'enclosed space safety',
  'man overboard',
  'an unsafe instruction from a senior',
  'watchkeeping and fatigue',
  'protecting the sea',
]);

export const TOPICS: readonly TopicRef[] = AREAS.flatMap((round) =>
  ROUND_TOPICS[round].map((topic) => ({
    id: topicId(round, topic.name),
    name: topic.name,
    round,
    safety: SAFETY.has(topic.name),
    topic,
  })),
);

const BY_ID = new Map(TOPICS.map((t) => [t.id, t]));
export const topicById = (id: string): TopicRef | undefined => BY_ID.get(id);

/** Topics a student on this course can be asked. */
export function courseTopics(courseId?: string): TopicRef[] {
  const course = courseById(courseId);
  return TOPICS.filter(
    ({ topic }) =>
      (!topic.graduate || course?.graduate) &&
      (!topic.departments || (course ? topic.departments.includes(course.department) : false)),
  );
}

// ---------------------------------------------------------------------------
// Mastery
// ---------------------------------------------------------------------------

export interface MarkEvent {
  mark: number | null;
  source: 'interview' | 'practice';
  counts: boolean;
  at: string;
}

export interface Mastery {
  topicId: string;
  /** 0..1, weighted toward recent marks. */
  score: number;
  /** Question difficulty this student is ready for. */
  level: 1 | 2 | 3;
  attempts: number;
  lastMark: number | null;
  lastAt: string | null;
  dueAt: string | null;
}

/** Below this many marks we say "not enough evidence" rather than a verdict. */
export const MIN_EVIDENCE = 3;

export type Standing = 'unseen' | 'early' | 'weak' | 'building' | 'strong';

export function standing(m: Pick<Mastery, 'attempts' | 'score'> | undefined): Standing {
  if (!m || m.attempts === 0) return 'unseen';
  if (m.attempts < MIN_EVIDENCE) return 'early';
  if (m.score < 0.5) return 'weak';
  return m.score < 0.75 ? 'building' : 'strong';
}

/** Rebuild a topic's standing from every mark the student has on it. */
export function replayMastery(id: string, events: readonly MarkEvent[]): Mastery {
  const ordered = events
    .filter((e) => e.counts && e.mark !== null)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const safety = topicById(id)?.safety ?? false;
  const m: Mastery = { topicId: id, score: 0, level: 1, attempts: 0, lastMark: null, lastAt: null, dueAt: null };
  let good = 0;
  let poor = 0;
  let level = 1;
  for (const e of ordered) {
    const mark = e.mark!;
    const value = mark / 4;
    // The first mark sets the score; later ones pull it, interviews harder.
    m.score = m.attempts === 0 ? value : m.score + (e.source === 'interview' ? 0.45 : 0.3) * (value - m.score);
    m.attempts += 1;
    good = mark >= 3 ? good + 1 : 0;
    poor = mark <= 1 ? poor + 1 : 0;
    if (good > 0 && good % 2 === 0) level = Math.min(3, level + 1);
    if (poor > 0 && poor % 2 === 0) level = Math.max(1, level - 1);
    const days = mark <= 1 ? (safety ? 0 : 2) : mark === 2 ? 3 : good >= 2 ? 21 : 7;
    m.lastMark = mark;
    m.lastAt = e.at;
    m.dueAt = new Date(Date.parse(e.at) + days * DAY).toISOString();
  }
  m.level = level as 1 | 2 | 3;
  return m;
}

// ---------------------------------------------------------------------------
// The 13-week course
// ---------------------------------------------------------------------------

/** 'panel' is a company room, 'retake' the weakest answers of an interview once more. */
export type SessionKind = 'drill' | 'round' | 'mock' | 'panel' | 'retake';
/** What counts as an interview of the course, and can be set as work. */
export type CourseKind = Exclude<SessionKind, 'retake'>;
export type PanelStyle = 'friendly' | 'standard' | 'strict';

export const SESSION_KINDS: Record<
  SessionKind,
  { label: string; minutes: number; rounds: Partial<Record<Round, { main: number; maxTurns: number }>> }
> = {
  // Single-round kinds take their round from the week's theme (see buildPlan).
  drill: { label: 'Daily drill', minutes: 8, rounds: { technical: { main: 5, maxTurns: 7 } } },
  round: { label: 'Single round', minutes: 12, rounds: { technical: { main: 8, maxTurns: 11 } } },
  mock: {
    label: 'Full mock',
    minutes: 10,
    rounds: {
      technical: { main: 5, maxTurns: 7 },
      core: { main: 4, maxTurns: 6 },
      hr: { main: 4, maxTurns: 6 },
    },
  },
  panel: { label: 'Company room', minutes: 20, rounds: { panel: { main: 10, maxTurns: 14 } } },
  retake: { label: 'Second try', minutes: 7, rounds: { panel: { main: 3, maxTurns: 5 } } },
};
/** How many weak answers the panel comes back to at the end of a company room. */
const RETURNS = 2;

export interface CourseWeek {
  week: number;
  title: string;
  topics: string[];
  style: PanelStyle;
  benchmark: boolean;
}

const T = (round: Area, ...names: string[]) => names.map((n) => topicId(round, n));

export const COURSE_WEEKS: readonly CourseWeek[] = [
  { week: 1, title: 'Introducing yourself and speaking clearly', topics: [...T('hr', 'introduction', 'school, marks and subjects', 'hobbies and interests'), ...T('technical', 'spoken English and clear explanation')], style: 'friendly', benchmark: true },
  { week: 2, title: 'Why the merchant navy, and what your family says', topics: T('hr', 'why the merchant navy', 'the chosen department', 'family and home', 'family support', 'money and motives'), style: 'friendly', benchmark: false },
  { week: 3, title: 'Floating, density and pressure', topics: T('technical', 'buoyancy and floating', 'pressure and fluids'), style: 'standard', benchmark: false },
  { week: 4, title: 'Ranks, departments and ship types', topics: T('core', 'departments and ranks on board', 'ship types and cargo', 'merchant navy and Indian Navy', 'basic ship language'), style: 'standard', benchmark: false },
  { week: 5, title: 'Forces, motion and quick sums', topics: T('technical', 'laws of motion and gravity', 'quick maths', 'forces, moments and stability', 'speed, distance and simple calculation', 'mechanical aptitude'), style: 'standard', benchmark: false },
  { week: 6, title: 'Fire, enclosed spaces and man overboard', topics: T('core', 'fire on board', 'enclosed space safety', 'man overboard'), style: 'standard', benchmark: false },
  { week: 7, title: 'Electricity, and the seas on the map', topics: [...T('technical', 'electricity', 'motors, generators and transformers', 'electrical machines and supply'), ...T('core', 'seas, straits and canals', 'the coast and ports of India')], style: 'standard', benchmark: true },
  { week: 8, title: 'Discipline, unsafe orders and owning mistakes', topics: [...T('core', 'an unsafe instruction from a senior', 'owning a mistake', 'watchkeeping and fatigue'), ...T('hr', 'discipline and authority')], style: 'strict', benchmark: false },
  { week: 9, title: 'Heat, corrosion and your place of work', topics: [...T('technical', 'heat and boiling', 'corrosion and everyday chemistry', 'heat engines', 'marine diesel engines', 'pumps and refrigeration', 'direction, angles and the globe'), ...T('core', 'the engine room', 'bridge equipment')], style: 'standard', benchmark: false },
  { week: 10, title: 'Life at sea, strengths and pressure', topics: T('hr', 'months away from home', 'strengths and weaknesses', 'pressure and failure', 'teamwork with different people', 'health, fitness and habits'), style: 'standard', benchmark: false },
  { week: 11, title: 'Conventions, pollution and knowing the company', topics: [...T('core', 'the main conventions', 'protecting the sea', 'shipping today'), ...T('hr', 'knowledge of the company', 'plan if not selected', 'long-term commitment')], style: 'strict', benchmark: false },
  { week: 12, title: 'Your weakest areas', topics: [], style: 'strict', benchmark: false },
  { week: 13, title: 'Final practice', topics: [], style: 'strict', benchmark: true },
];

/** Course week for a batch start date: 1..13, or null before it starts. */
export function courseWeek(startsOn: string | null | undefined, now = Date.now()): number | null {
  if (!startsOn) return null;
  const days = Math.floor((now - Date.parse(startsOn)) / DAY);
  return Number.isFinite(days) && days >= 0 ? Math.min(COURSE_WEEKS.length, Math.floor(days / 7) + 1) : null;
}

/** A week is four drills, two single rounds and one full mock, spread out. */
const WEEK_ORDER: readonly CourseKind[] = ['drill', 'round', 'drill', 'drill', 'round', 'drill', 'mock'];
/** Without the interviewer's own follow-ups. */
export const QUESTIONS_A_WEEK = WEEK_ORDER.reduce((n, kind) => n + Object.values(SESSION_KINDS[kind].rounds).reduce((m, r) => m + r.main, 0), 0);

/** From this week on the full interview is in a company room, except where progress is measured. */
export const ROOMS_FROM = 5;

/** What to do next, given what was finished this week. The benchmark comes first. */
export function recommendKind(doneThisWeek: readonly CourseKind[], benchmarkWeek: boolean, week: number | null = null): CourseKind {
  const order: CourseKind[] = benchmarkWeek ? ['mock', ...WEEK_ORDER.slice(0, 6)] : [...WEEK_ORDER];
  for (const done of doneThisWeek) {
    // A company room is the full interview of a later week.
    const i = order.indexOf(done === 'panel' ? 'mock' : done);
    if (i >= 0) order.splice(i, 1);
  }
  const next = order[0] ?? 'drill';
  return next === 'mock' && !benchmarkWeek && week !== null && week >= ROOMS_FROM ? 'panel' : next;
}

// ---------------------------------------------------------------------------
// Planning a session
// ---------------------------------------------------------------------------

export interface BankQuestion {
  id: string;
  topicId: string;
  round: Area;
  level: number;
  text: string;
  key: string;
  /** Companies whose candidates reported this theme. */
  companies?: readonly string[];
}

export type SlotReason = 'benchmark' | 'theme' | 'weak' | 'due' | 'new' | 'company' | 'retake';

export interface PlanSlot {
  questionId: string;
  topicId: string;
  topic: string;
  question: string;
  /** Approved marking points. Never sent to the browser. */
  key: string;
  level: number;
  safety: boolean;
  reason: SlotReason;
  /** Who asks it. Absent: Aria. */
  by?: Panelist;
  /** Something from the student's form is in the words, so no recording of it is kept. */
  personal?: true;
  /** What this student got wrong here before, for the interviewer's follow-ups. Never sent to the browser. */
  known?: string;
}

export interface SessionPlan {
  version: 1;
  kind: SessionKind;
  week: number | null;
  benchmark: boolean;
  style: PanelStyle;
  /** Short note about this student for the interviewer. */
  brief: string;
  rounds: Partial<Record<Round, { maxTurns: number; slots: PlanSlot[]; returns?: number }>>;
  /** The company room this is held in. */
  company?: string;
  /** What the student wrote about themselves, as it was when this began. */
  form?: Form;
  /** The interview whose weakest answers are tried again. */
  of?: string;
}

export const PLAN_ROUNDS: readonly Round[] = ['technical', 'core', 'hr', 'panel'];
/** The longest this interview may take in one round. */
export const minutesOf = (plan: Pick<SessionPlan, 'kind'>): number => SESSION_KINDS[plan.kind].minutes;
export const planRounds = (plan: Pick<SessionPlan, 'rounds'>): Round[] => PLAN_ROUNDS.filter((r) => plan.rounds[r]);

/** Small deterministic generator, so a plan can be reproduced from its seed. */
function rng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PlanInput {
  kind: CourseKind;
  courseId?: string;
  week: number | null;
  bank: readonly BankQuestion[];
  mastery: ReadonlyMap<string, Mastery>;
  /** Question id to when it was last asked. */
  lastAsked: ReadonlyMap<string, string>;
  seed: number;
  now?: number;
  /** One topic only: "practise this" from a report. */
  focusTopic?: string;
  form?: Form | null;
  /** For a company room. */
  company?: Company;
  /** What the learning agent suggests, best first, and what it tells the interviewer. Never used where progress is measured. */
  focus?: readonly string[];
  notes?: string;
  /** Topic to the idea this student still gets wrong in it. */
  known?: ReadonlyMap<string, string>;
}

/** A question heard within this many days comes back for revision only. */
export const REPEAT_GAP_DAYS = 14;

/** A round with fewer questions than this is not worth holding. */
const FEWEST = 3;

/** Rounds that students on this course cannot be asked, because too few questions are ready. */
export function shortRounds(bank: readonly BankQuestion[], courseId?: string): Area[] {
  const own = new Set(courseTopics(courseId).map((t) => t.id));
  return AREAS.filter((r) => bank.filter((q) => q.round === r && own.has(q.topicId)).length < FEWEST);
}

/** The round whose questions are missing, so the caller can say what is needed. */
export class NotEnoughQuestions extends Error {
  constructor(readonly round: Round) {
    super(`Not enough approved questions for the ${round} round.`);
  }
}

/** The question as this student would hear it, or null when a blank stays empty. */
function wording(q: BankQuestion, input: PlanInput): Pick<PlanSlot, 'question' | 'key' | 'personal'> | null {
  const filled = fillIn(q.text, input.form, input.company?.short);
  if (!filled) return null;
  const about = input.company && q.text.includes('{company}') ? ` What is known about ${input.company.short}: ${companyKey(input.company)}` : '';
  return { question: filled.text, key: q.key + about, ...(filled.personal ? { personal: true as const } : {}) };
}

export function buildPlan(input: PlanInput): SessionPlan {
  const now = input.now ?? Date.now();
  const week = COURSE_WEEKS.find((w) => w.week === input.week);
  const benchmark = input.kind === 'mock' && Boolean(week?.benchmark) && !input.focusTopic;
  // Benchmarks use one fixed seed, so every student and every benchmark week
  // draws the same topics at the same level.
  const random = rng(benchmark ? 20_270 : input.seed);
  const topics = courseTopics(input.courseId);
  const theme = new Set(week?.topics ?? []);
  const spec = SESSION_KINDS[input.kind];

  const isDue = (id: string) => {
    const due = input.mastery.get(id)?.dueAt;
    return Boolean(due && Date.parse(due) <= now);
  };
  const isWeak = (id: string) => {
    const m = input.mastery.get(id);
    return Boolean(m && m.attempts > 0 && m.score < 0.5);
  };

  /** Days since this question was last asked. */
  const age = (questionId: string) => {
    const asked = input.lastAsked.get(questionId);
    return asked ? (now - Date.parse(asked)) / DAY : Infinity;
  };
  const isFresh = (q: BankQuestion) => age(q.id) >= REPEAT_GAP_DAYS;

  let rounds = spec.rounds;
  if (input.kind === 'drill' || input.kind === 'round') {
    const only = Object.values(spec.rounds)[0]!;
    rounds = { [pickRound()]: only };
  }

  /** The round a short session belongs in: focus, then theme, then weakness. */
  function pickRound(): Area {
    const focus = input.focusTopic ? topicById(input.focusTopic) : undefined;
    if (focus) return focus.round;
    // Not a round whose questions were nearly all asked in the last two weeks, as long as there is another.
    const need = Object.values(spec.rounds)[0]!.main;
    const own = new Map(topics.map((t) => [t.id, t.round]));
    const open = AREAS.filter((r) => input.bank.filter((q) => own.get(q.topicId) === r && isFresh(q)).length >= need);
    const choose = open.length ? topics.filter((t) => open.includes(t.round)) : topics;
    const themed = choose.filter((t) => theme.has(t.id));
    const weak = choose.filter((t) => isWeak(t.id));
    const pool = themed.length && random() < 0.65 ? themed : weak.length ? weak : themed.length ? themed : choose;
    return pool[Math.floor(random() * pool.length)]!.round;
  }

  const used = new Set<string>();
  const pick = (topic: TopicRef, reason: SlotReason, repeats: boolean): PlanSlot | null => {
    const want = benchmark ? 2 : (input.mastery.get(topic.id)?.level ?? 1);
    const choices = input.bank
      // The same words for everybody where progress is measured, so nothing from a form.
      .filter((q) => q.topicId === topic.id && !used.has(q.id) && (repeats || isFresh(q)) && !(benchmark && q.text.includes('{')) && wording(q, input))
      .map((q) => {
        // Never-asked first, then the longest ago; then the nearest level.
        const days = age(q.id);
        const penalty = days === Infinity ? 0 : days >= REPEAT_GAP_DAYS ? 2 : 10 + (REPEAT_GAP_DAYS - days);
        // A question about this student, or one this company is known for, before one for everybody.
        const own = (/\{[a-z]+\}/.test(q.text.replace('{company}', '')) ? (input.kind === 'panel' ? 3 : 0.8) : 0) + (input.company && q.companies?.includes(input.company.id) ? 1.2 : 0);
        return { q, cost: penalty + Math.abs(q.level - want) + random() * 0.5 - own };
      })
      .sort((a, b) => a.cost - b.cost);
    const best = choices[0]?.q;
    if (!best) return null;
    used.add(best.id);
    return {
      questionId: best.id,
      topicId: topic.id,
      topic: topic.name,
      ...wording(best, input)!,
      level: best.level,
      ...(input.kind === 'mock' || input.kind === 'panel' ? { by: ASKS[topic.round] } : {}),
      safety: topic.safety,
      reason,
      ...(!benchmark && input.known?.has(topic.id) ? { known: input.known.get(topic.id)! } : {}),
    };
  };

  const out: SessionPlan['rounds'] = {};
  const areas: Partial<Record<Area, { main: number; maxTurns: number }>> = { ...rounds };
  if (input.kind === 'panel') for (const a of AREAS) areas[a] = { main: (input.company?.mix ?? EVEN)[a], maxTurns: 0 };
  const favourites = new Set(input.company?.topics ?? []);
  for (const round of AREAS) {
    const size = areas[round];
    if (!size) continue;
    const pool = topics.filter((t) => t.round === round);
    const order: Array<{ t: TopicRef; reason: SlotReason }> = [];
    const add = (list: TopicRef[], reason: SlotReason, limit = Infinity) => {
      const shuffled = list.map((t) => ({ t, k: random() })).sort((a, b) => a.k - b.k).map((x) => x.t);
      let n = 0;
      for (const t of shuffled) {
        if (n >= limit) break;
        if (order.some((o) => o.t.id === t.id)) continue;
        order.push({ t, reason });
        n += 1;
      }
    };
    if (input.focusTopic) {
      const focus = pool.filter((t) => t.id === input.focusTopic);
      for (let i = 0; i < size.main; i++) for (const t of focus) order.push({ t, reason: 'theme' });
    } else if (benchmark) {
      add(pool, 'benchmark');
    } else if (input.kind === 'panel') {
      // Every room begins with who they are, and asks what they know about the company.
      if (round === 'hr') add(pool.filter((t) => t.id === INTRODUCTION || (input.company && t.id === COMPANY_TOPIC)), 'company');
      // A real panel has the form in front of it, so some of it is about this student alone.
      if (round === 'hr' && input.form) add(pool.filter((t) => input.bank.some((q) => q.topicId === t.id && isFresh(q) && wording(q, input)?.personal)), 'new', size.main > 4 ? 2 : 1);
      add(pool.filter((t) => t.safety && isDue(t.id) && isWeak(t.id)), 'due', 1);
      add(pool.filter((t) => favourites.has(t.id)), 'company', Math.ceil(size.main * 0.8));
      add(pool.filter((t) => isWeak(t.id)), 'weak', 1);
      add(pool, 'new');
    } else {
      // Urgent safety revision always comes back in the very next session.
      add(pool.filter((t) => t.safety && isDue(t.id) && isWeak(t.id)), 'due');
      // Then what the learning agent found: the idea that carries the most others.
      add((input.focus ?? []).flatMap((id) => pool.filter((t) => t.id === id)), 'weak', size.main > 4 ? 2 : 1);
      add(pool.filter((t) => theme.has(t.id)), 'theme', Math.ceil(size.main * 0.5));
      add(pool.filter((t) => isWeak(t.id)), 'weak', Math.ceil(size.main * 0.3));
      add(pool.filter((t) => isDue(t.id)), 'due', Math.ceil(size.main * 0.2));
      add(pool.filter((t) => !input.mastery.get(t.id)?.attempts), 'new');
      add(pool, 'new');
    }

    const slots: PlanSlot[] = [];
    // First pass one question per topic; further passes reuse topics if needed.
    // A question from the last two weeks comes back only on a weak topic, or
    // when there is nothing else left to ask.
    for (let pass = 0; pass < 8 && slots.length < size.main; pass++) {
      for (const { t, reason } of order) {
        if (slots.length >= size.main) break;
        const slot = pick(t, reason, pass >= 4 || benchmark || Boolean(input.focusTopic) || ((reason === 'weak' || reason === 'due') && isWeak(t.id)));
        if (slot) slots.push(slot);
      }
    }
    if (slots.length < Math.min(FEWEST, size.main)) throw new NotEnoughQuestions(round);
    if (input.kind === 'panel' && round !== 'hr') slots.sort((a, b) => a.level - b.level);
    // A real panel opens the personal interview with the introduction.
    const intro = slots.findIndex((s) => s.topicId === INTRODUCTION);
    if (intro > 0) slots.unshift(...slots.splice(intro, 1));
    out[round] = { maxTurns: size.maxTurns - (size.main - slots.length), slots };
  }
  if (input.kind === 'panel') {
    const slots = seat(out);
    const size = spec.rounds.panel!;
    for (const a of AREAS) delete out[a];
    out.panel = { maxTurns: slots.length + size.maxTurns - size.main, slots, returns: RETURNS };
  }

  return {
    version: 1,
    kind: input.kind,
    week: input.week,
    benchmark,
    style: input.company?.style ?? week?.style ?? 'standard',
    brief: benchmark ? '' : [studentBrief(input.mastery), input.notes].filter(Boolean).join(' '),
    rounds: out,
    ...(input.company ? { company: input.company.id } : {}),
    ...(input.form && Object.keys(input.form).length && !benchmark ? { form: input.form } : {}),
  };
}

const INTRODUCTION = topicId('hr', 'introduction');
const COMPANY_TOPIC = topicId('hr', 'knowledge of the company');
const EVEN: Record<Area, number> = { technical: 3, core: 3, hr: 4 };

/** The order at the table: the person first, then each member of the panel asks two or so before it goes round. */
function seat(rounds: SessionPlan['rounds']): PlanSlot[] {
  const left: Record<Area, PlanSlot[]> = { technical: [...(rounds.technical?.slots ?? [])], core: [...(rounds.core?.slots ?? [])], hr: [...(rounds.hr?.slots ?? [])] };
  const out: PlanSlot[] = [];
  const order: readonly Area[] = ['hr', 'technical', 'core'];
  while (AREAS.some((a) => left[a].length)) for (const a of order) out.push(...left[a].splice(0, 2));
  return out;
}

/** The answers worth another try, weakest first: unsafe ones, then by mark. Good ones are left alone. */
export function weakest<T extends { mark: number | null; unsafe: boolean }>(answers: readonly T[], most = SESSION_KINDS.retake.rounds.panel!.main): T[] {
  return answers.filter((a) => a.mark !== null && (a.unsafe || a.mark <= 2)).sort((a, b) => Number(b.unsafe) - Number(a.unsafe) || a.mark! - b.mark!).slice(0, most);
}

/** The same questions once more, in the same words and by the same people. */
export function retakePlan(from: SessionPlan, of: string, slots: readonly PlanSlot[]): SessionPlan {
  const size = SESSION_KINDS.retake.rounds.panel!;
  return {
    version: 1, kind: 'retake', week: from.week, benchmark: false, style: from.style, brief: '', of,
    rounds: { panel: { maxTurns: slots.length + size.maxTurns - size.main, slots: slots.map((s) => ({ ...s, reason: 'retake' as const })) } },
    ...(from.company ? { company: from.company } : {}),
    ...(from.form ? { form: from.form } : {}),
  };
}

/** What a round is called in this interview. */
export const roundTitle = (plan: Pick<SessionPlan, 'kind' | 'company'>, round: Round, title: string): string =>
  plan.kind === 'retake' ? SESSION_KINDS.retake.label : round === 'panel' ? `${companyById(plan.company)?.short ?? 'Company'} style panel` : title;

/** What the interviewer is told about the student. Short by design. */
export function studentBrief(mastery: ReadonlyMap<string, Mastery>): string {
  const seen = [...mastery.values()].filter((m) => m.attempts > 0 && topicById(m.topicId));
  if (!seen.length) return '';
  const name = (m: Mastery) => topicById(m.topicId)!.name;
  const weak = seen.filter((m) => m.score < 0.5).sort((a, b) => a.score - b.score).slice(0, 3).map(name);
  const strong = seen.filter((m) => standing(m) === 'strong').sort((a, b) => b.score - a.score).slice(0, 2).map(name);
  return [
    weak.length ? `Has struggled with: ${weak.join('; ')}.` : '',
    strong.length ? `Usually strong on: ${strong.join('; ')}.` : '',
  ].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

type Marked = ReadonlyArray<{ mark: number | null }>;

/** Percentage over marked answers only. Null when nothing was marked. */
export function percentOf(answers: Marked): number | null {
  const marked = answers.filter((a) => a.mark !== null);
  if (!marked.length) return null;
  return Math.round((marked.reduce((n, a) => n + a.mark!, 0) / (marked.length * 4)) * 100);
}

/** How many of its questions an interview needs answered to get a score. One good answer out of thirteen is not 100%. */
export const enoughAnswers = (asked: number): number => Math.ceil(asked / 2);

export const questionsIn = (plan: SessionPlan): number => planRounds(plan).reduce((n, r) => n + plan.rounds[r]!.slots.length, 0);

/** The score of an interview, or null when it was too short to have one. Without one it is not compared or averaged either. */
export const scoreOf = (plan: SessionPlan, answers: Marked): number | null => (answers.length < enoughAnswers(questionsIn(plan)) ? null : percentOf(answers));

export function bandOf(percent: number): string {
  if (percent >= 80) return 'Strong';
  if (percent >= 65) return 'Good';
  if (percent >= 45) return 'Building';
  return 'Needs work';
}

export const MARK_LABELS = ['Wrong or unsafe', 'Weak', 'Partly right', 'Good', 'Excellent'] as const;
