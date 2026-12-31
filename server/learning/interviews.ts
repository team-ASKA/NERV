/**
 * Planned interviews: the server picks the questions from the student's own
 * record, keeps the transcript and decides when a round is over. The browser
 * only carries the voice.
 */

import { randomUUID } from 'node:crypto';
import type { Caller } from '../access.js';
import { again, isUniqueViolation, json, sql, type Db } from '../db/index.js';
import { ApiError, conflict, notFound } from '../errors.js';
import { enqueue } from '../jobs/queue.js';
import { dateStart, indiaDayStart, DAY } from '../lib/time.js';
import type { Round } from '../../shared/rounds.js';
import { COMPANIES, companyById, type Company } from '../../shared/companies.js';
import {
  COURSE_WEEKS, NotEnoughQuestions, REPEAT_GAP_DAYS, buildPlan, courseWeek, planRounds, recommendKind, retakePlan, topicById, weakest, type CourseKind, type SessionKind, type SessionPlan,
} from '../../shared/learning.js';
import type { StoredTurn } from '../../shared/plannedTurn.js';
import { watchLevel, type WatchLevel } from '../../shared/watch.js';
import type { Content } from './content.js';
import { settleFairPlay } from './fairplay.js';
import { loadForm } from './form.js';
import { knownOn, loadIdeas, loadMind } from './mind.js';
import { loadMastery } from './record.js';
import { keepsSound } from './sound.js';
import type { Half } from './turns.js';

/** An interview nobody has touched for this long is closed, not resumed. */
export const STALE_HOURS = 3;
const TRIAL_DAILY = 20;
/** Second tries at weak answers cost no interview, so they have a small limit of their own. */
export const RETAKES_DAILY = 3;

export interface InterviewRow {
  id: string;
  user_id: string;
  institute_id: string | null;
  status: 'active' | 'complete' | 'abandoned';
  kind: SessionKind;
  plan: SessionPlan;
  course: string | null;
  current_round: Round;
  assignment_id: string | null;
  /** What the fair play check watches. */
  watch: WatchLevel | null;
  /** How the student comes across is read, and the interviewer reacts to it. */
  moods: boolean;
  /** The sound of the answers is kept for a while. */
  keep_sound: boolean;
  /** The interview whose weakest answers this tries again. It counts as none of the course's own. */
  retake_of: string | null;
  counted_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export const courseIdOf = (c: Caller): string | undefined => c.member?.course ?? c.batch?.course ?? undefined;
export const weekOf = (c: Caller): number | null => courseWeek(c.batch?.starts_on, Date.now() + 5.5 * 3_600_000);

/** What the browser may know: never the questions ahead or the marking points. */
export function publicPlan(plan: SessionPlan, done: ReadonlySet<string> = new Set()) {
  return {
    kind: plan.kind,
    week: plan.week,
    benchmark: plan.benchmark,
    style: plan.style,
    company: plan.company ?? null,
    rounds: planRounds(plan).map((r) => ({ round: r, people: [...new Set(plan.rounds[r]!.slots.map((s) => s.by ?? 'hr'))], questions: plan.rounds[r]!.slots.length, maxTurns: plan.rounds[r]!.maxTurns, done: done.has(r) })),
  };
}

export const liveInterview = (db: Db, userId: string): Promise<InterviewRow | null> =>
  db.one<InterviewRow>(sql`select * from interviews where user_id = ${userId} and status = 'active'`);

/** The caller's own interview. Anyone else's id is not found. */
export async function ownInterview(db: Db, id: string, userId: string): Promise<InterviewRow> {
  const r = await db.one<InterviewRow>(sql`select * from interviews where id = ${id} and user_id = ${userId}`);
  if (!r) throw notFound('That interview');
  return r;
}

/**
 * Close an interview. If anything was answered it gets a report, so ending
 * early or walking away never loses work. Safe to repeat.
 */
export async function closeInterview(db: Db, i: Pick<InterviewRow, 'id'>): Promise<'reported' | 'empty'> {
  return again(() => db.tx(async (t) => {
    const open = await t.one(sql`select 1 as ok from interviews where id = ${i.id} and status = 'active' for update`);
    if (open && (await keepLastWords(t, i.id))) await t.run(sql`update interviews set counted_at = coalesce(counted_at, now()) where id = ${i.id}`);
    const r = await t.one<{ counted_at: string | null }>(sql`
      update interviews set status = case when counted_at is null then 'abandoned' else 'complete' end,
             completed_at = coalesce(completed_at, now()), updated_at = now()
       where id = ${i.id} returning counted_at`);
    if (!r?.counted_at) return 'empty';
    await settleFairPlay(t, i.id);
    await enqueue(t, 'report', i.id);
    return 'reported';
  }));
}

/** Someone who lost the connection in the middle of an answer and never came back: what they had said is their answer. */
async function keepLastWords(t: Db, id: string): Promise<boolean> {
  let kept = false;
  const rounds = await t.many<{ round: Round; half: Half }>(sql`select round, half from interview_rounds where interview_id = ${id} and half->>'text' is not null`);
  for (const { round, half } of rounds) {
    const turns = await interviewTurns(t, id, round);
    const last = turns[turns.length - 1];
    const question = last?.role === 'candidate' ? turns[turns.length - 2] : last;
    if (!last || question?.turnId !== half.question || !half.text) continue;
    if (last.role === 'candidate') await t.run(sql`update interview_turns set text = ${half.text} where id = ${last.turnId}`);
    else await t.run(sql`insert into interview_turns (id, interview_id, round, seq, role, text, slot, input) values (${randomUUID()}, ${id}, ${round}, ${last.seq + 1}, 'candidate', ${half.text}, ${last.slot}, 'voice')`);
    if (last.slot !== null) kept = true;
  }
  return kept;
}

export async function closeStale(db: Db): Promise<number> {
  const rows = await db.many<{ id: string }>(sql`select id from interviews where status = 'active'
    and updated_at < now() - make_interval(hours => ${STALE_HOURS}) limit 200`);
  for (const r of rows) await closeInterview(db, r);
  return rows.length;
}

export interface Allowance {
  today: number;
  perDay: number;
  total: number;
  limit: number | null;
}

export async function allowance(db: Db, c: Caller): Promise<Allowance> {
  const from = c.batch ? dateStart(c.batch.starts_on) : '2000-01-01T00:00:00Z';
  const r = await db.one<{ today: number; total: number }>(sql`
    select count(*) filter (where counted_at >= ${indiaDayStart()}::timestamptz)::int as today, count(*)::int as total
      from interviews where user_id = ${c.user.id} and retake_of is null and counted_at >= ${from}::timestamptz`);
  const student = c.member?.role === 'student' ? c.institute : null;
  return { today: r!.today, perDay: student?.daily_sessions ?? TRIAL_DAILY, total: r!.total, limit: student?.total_sessions ?? null };
}

/** Kinds already done in the current course week, for the recommendation. */
export async function doneThisWeek(db: Db, c: Caller): Promise<CourseKind[]> {
  const week = weekOf(c);
  const from = week && c.batch ? new Date(Date.parse(dateStart(c.batch.starts_on)) + (week - 1) * 7 * DAY) : new Date(Date.now() - 7 * DAY);
  // One that turned out too short for a score has still to be done.
  const rows = await db.many<{ kind: CourseKind }>(sql`select i.kind from interviews i left join reports r on r.interview_id = i.id
    where i.user_id = ${c.user.id} and i.retake_of is null and i.counted_at >= ${from.toISOString()}::timestamptz and (r.interview_id is null or r.percent is not null)`);
  return rows.map((r) => r.kind);
}

export interface StartOptions {
  kind?: CourseKind;
  /** The company room to hold it in. Only for a panel. */
  company?: string;
  focusTopic?: string;
  replace?: boolean;
  assignmentId?: string;
}

/**
 * When each question was last put to this student. An answer is on record once
 * it has been marked, but a question also counts when it was only heard: the
 * interview was broken off, or its report is still being written.
 */
async function lastAsked(db: Db, userId: string): Promise<Map<string, string>> {
  const rows = await db.many<{ question_id: string; at: string }>(sql`
    select question_id, max(at) as at from (
      select question_id, created_at as at from answer_marks where user_id = ${userId}
      union all
      select i.plan->'rounds'->t.round->'slots'->t.slot->>'questionId', t.created_at
        from interviews i join interview_turns t on t.interview_id = i.id
       where i.user_id = ${userId} and i.created_at > now() - make_interval(days => ${REPEAT_GAP_DAYS + 1}::int) and t.role = 'interviewer' and t.kind = 'main'
    ) heard where question_id is not null group by question_id`);
  return new Map(rows.map((r) => [r.question_id, r.at]));
}

/** The interview under way, or null after closing one that is stale or to be replaced. */
async function stillOpen(db: Db, userId: string, replace: boolean): Promise<InterviewRow | null> {
  const live = await liveInterview(db, userId);
  if (!live) return null;
  const stale = Date.now() - Date.parse(live.updated_at) > STALE_HOURS * 3_600_000;
  if (!stale && !replace) return live;
  await closeInterview(db, live);
  return null;
}

/** The room this student has been in least, so that nobody meets the same company every week. */
async function nextRoom(db: Db, userId: string): Promise<Company> {
  const rows = await db.many<{ company: string; n: number }>(sql`select plan->>'company' as company, count(*)::int as n from interviews
    where user_id = ${userId} and kind = 'panel' and counted_at is not null group by 1`);
  const been = new Map(rows.map((r) => [r.company, r.n]));
  return [...COMPANIES].sort((a, b) => (been.get(a.id) ?? 0) - (been.get(b.id) ?? 0))[0]!;
}

async function create(db: Db, c: Caller, plan: SessionPlan, assignmentId: string | null): Promise<{ created: boolean; interview: InterviewRow }> {
  const inst = c.institute;
  try {
    const row = await db.one<InterviewRow>(sql`
      insert into interviews (user_id, institute_id, kind, plan, course, current_round, assignment_id, watch, moods, keep_sound, retake_of)
      values (${c.user.id}, ${c.member?.institute_id ?? null}, ${plan.kind}, ${json(plan)}, ${courseIdOf(c) ?? null}, ${planRounds(plan)[0]!}, ${assignmentId}, ${watchLevel(inst?.fair_play ?? 'mocks', plan.kind)}, ${inst?.moods ?? true},
        ${keepsSound(inst?.keep_sound ?? false, plan.kind)}, ${plan.of ?? null}) returning *`);
    return { created: true, interview: row! };
  } catch (err) {
    // Two tabs pressed Start together: the other one won.
    const other = isUniqueViolation(err) ? await liveInterview(db, c.user.id) : null;
    if (other) return { created: false, interview: other };
    throw err;
  }
}

/** The weakest answers of one interview once more, in the same words. The report puts both tries side by side. */
export async function startRetake(db: Db, c: Caller, of: string, replace = false): Promise<{ created: boolean; interview: InterviewRow }> {
  const from = await ownInterview(db, of, c.user.id);
  const live = await stillOpen(db, c.user.id, replace);
  if (live) return { created: false, interview: live };
  if (from.retake_of) throw conflict('That was a second try already. Choose the interview it belongs to.');
  const marks = await db.many<{ round: Round; slot: number; mark: number | null; unsafe: boolean }>(sql`select round, slot, mark, unsafe from answer_marks where interview_id = ${of} order by slot`);
  const slots = weakest(marks).flatMap((m) => from.plan.rounds[m.round]?.slots[m.slot] ?? []);
  if (!slots.length) throw conflict(marks.length ? 'Nothing in that interview needs a second try.' : 'That interview has no marks yet.');
  const today = await db.one<{ n: number }>(sql`select count(*)::int as n from interviews where user_id = ${c.user.id} and retake_of is not null and counted_at >= ${indiaDayStart()}::timestamptz`);
  if (today!.n >= RETAKES_DAILY) throw new ApiError('quota', `You have done ${RETAKES_DAILY} second tries today. Sleep on it, and come back tomorrow.`, { retryable: false });
  return create(db, c, retakePlan(from.plan, of, slots), null);
}

/** Creates the next interview, or returns the one already open. */
export async function startInterview(db: Db, content: Content, c: Caller, o: StartOptions): Promise<{ created: boolean; interview: InterviewRow }> {
  const live = await stillOpen(db, c.user.id, o.replace ?? false);
  if (live) return { created: false, interview: live };

  const used = await allowance(db, c);
  if (used.limit !== null && used.total >= used.limit) {
    throw new ApiError('quota', 'You have used all the interviews in your course. Practice stays open.', { retryable: false });
  }
  if (used.today >= used.perDay) {
    throw new ApiError('quota', `You have done your ${used.perDay === 1 ? 'interview' : `${used.perDay} interviews`} for today. Practise single questions, and come back tomorrow.`, { retryable: false });
  }

  let { kind, focusTopic, company } = o;
  let assignmentId: string | null = null;
  if (o.assignmentId) {
    const a = await db.one<{ id: string; kind: CourseKind | null; topic_id: string | null; company: string | null }>(sql`
      select id, kind, topic_id, company from assignments where id = ${o.assignmentId} and closed_at is null and type = 'interview'
        and institute_id = ${c.member?.institute_id ?? null} and (batch_id = ${c.member?.batch_id ?? null} or ${c.member?.id ?? null} = any(member_ids))`);
    if (!a) throw notFound('That assignment');
    assignmentId = a.id;
    kind = a.kind ?? kind;
    focusTopic = a.topic_id ?? undefined;
    company = a.company ?? company;
  }
  if (focusTopic && !topicById(focusTopic)) throw notFound('That topic');
  if (company && !companyById(company)) throw notFound('That company');
  const week = weekOf(c);
  kind ??= focusTopic ? 'drill' : company ? 'panel' : recommendKind(await doneThisWeek(db, c), COURSE_WEEKS.find((w) => w.week === week)?.benchmark ?? false, week);
  const room = kind === 'panel' ? companyById(company) ?? (await nextRoom(db, c.user.id)) : undefined;

  const courseId = courseIdOf(c);
  const [bank, mastery, asked, { form }, mind, ideas] = await Promise.all([
    content.bank(),
    loadMastery(db, c.user.id),
    lastAsked(db, c.user.id),
    loadForm(db, c.user.id),
    loadMind(db, c.user.id),
    loadIdeas(db, c.user.id),
  ]);
  let plan: SessionPlan;
  try {
    plan = buildPlan({
      kind, courseId, week, bank, mastery, focusTopic, lastAsked: asked, form, company: room, focus: mind?.focus.map((f) => f.topicId), notes: mind?.brief, known: knownOn(ideas),
      seed: Math.floor(Math.random() * 2 ** 31),
    });
  } catch (err) {
    if (!(err instanceof NotEnoughQuestions)) throw err;
    throw new ApiError('unavailable', 'There are not enough approved questions for this interview yet. More have to be approved first.', { retryable: false });
  }
  return create(db, c, plan, assignmentId);
}

export async function interviewTurns(db: Db, id: string, round?: Round): Promise<Array<StoredTurn & { round: Round }>> {
  return db.many(sql`select id as "turnId", seq, role, text, slot, kind, purpose, mood, round from interview_turns
    where interview_id = ${id} ${round ? sql`and round = ${round}` : sql``} order by created_at, seq`);
}

export async function doneRounds(db: Db, id: string): Promise<Set<string>> {
  return new Set((await db.many<{ round: string }>(sql`select round from interview_rounds where interview_id = ${id} and status = 'complete'`)).map((r) => r.round));
}
