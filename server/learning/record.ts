/** A student's learning record: reading it, and rebuilding it from their marks. */

import { createHash } from 'node:crypto';
import { join, json, sql, type Db } from '../db/index.js';
import { indiaDate } from '../lib/time.js';
import type { Round } from '../../shared/rounds.js';
import { replayMastery, standing, topicById, type Mastery } from '../../shared/learning.js';
import type { InterviewPoint } from '../../shared/views.js';

export interface MarkRow {
  id: string;
  user_id: string;
  institute_id: string | null;
  interview_id: string | null;
  source: 'interview' | 'practice';
  round: Round;
  slot: number;
  topic_id: string;
  question_id: string | null;
  question: string;
  answer: string;
  mark: number | null;
  ai_mark: number | null;
  reason: string;
  better: string;
  /** The student's own words that decided the mark. */
  quote: string;
  unsafe: boolean;
  benchmark: boolean;
  counts: boolean;
  corrected_by: string | null;
  corrected_at: string | null;
  created_at: string;
}

/** Stable id for a slot's mark, so writing a report twice updates one row. */
export function markId(interviewId: string, round: string, slot: number): string {
  const h = createHash('sha256').update(`${interviewId}:${round}:${slot}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** The parts of every mark that decide what comes next. The long text stays in the database. */
type MarkFact = Pick<MarkRow, 'source' | 'topic_id' | 'mark' | 'unsafe' | 'counts' | 'created_at'>;
const marksFor = (db: Db, userId: string): Promise<MarkFact[]> =>
  db.many<MarkFact>(sql`select source, topic_id, mark, unsafe, counts, created_at
    from answer_marks where user_id = ${userId} order by created_at, id`);

/** The newest mark on each question. It decides what still has to be fixed: a mistake put right is over. */
export async function lastMarks(db: Db, userId: string): Promise<Map<string, { mark: number; at: string }>> {
  const rows = await db.many<{ question_id: string; mark: number; at: string }>(sql`
    select distinct on (question_id) question_id, mark, created_at as at from answer_marks
     where user_id = ${userId} and question_id is not null and mark is not null order by question_id, created_at desc, id desc`);
  return new Map(rows.map((r) => [r.question_id, r]));
}
export const isMistake = (last: { mark: number } | undefined): boolean => last !== undefined && last.mark <= 2;

/** Every interview of the course with a report, oldest first. Second tries are not among them. One that was too short has no percentage. */
export const interviewHistory = (db: Db, userId: string): Promise<InterviewPoint[]> =>
  db.many<InterviewPoint>(sql`
    select m.interview_id as id, i.kind, min(m.created_at) as date, bool_or(m.benchmark) as benchmark, r.percent
      from answer_marks m join reports r on r.interview_id = m.interview_id join interviews i on i.id = m.interview_id
     where m.user_id = ${userId} and i.retake_of is null group by m.interview_id, i.kind, r.percent order by min(m.created_at), m.interview_id`);

export const scored = <T extends { percent: number | null }>(history: readonly T[]): Array<T & { percent: number }> =>
  history.filter((h): h is T & { percent: number } => h.percent !== null);

/** The latest five, which is what everyone sees as "average". */
export function averageOf(history: ReadonlyArray<{ percent: number | null }>): number | null {
  const recent = scored(history).slice(-5);
  return recent.length ? Math.round(recent.reduce((n, h) => n + h.percent, 0) / recent.length) : null;
}

export async function loadMastery(db: Db, userId: string): Promise<Map<string, Mastery>> {
  const rows = await db.many<{ topic_id: string; score: number; level: number; attempts: number; last_mark: number | null; last_at: string | null; due_at: string | null }>(
    sql`select * from topic_mastery where user_id = ${userId}`,
  );
  return new Map(
    rows.map((r) => [
      r.topic_id,
      {
        topicId: r.topic_id, score: r.score, level: Math.min(3, Math.max(1, r.level)) as 1 | 2 | 3, attempts: r.attempts,
        lastMark: r.last_mark, lastAt: r.last_at, dueAt: r.due_at,
      },
    ]),
  );
}

const group = <T>(rows: readonly T[], key: (r: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const list = out.get(key(r));
    if (list) list.push(r);
    else out.set(key(r), [r]);
  }
  return out;
};

/**
 * Recompute topic standings and the summary a teacher sees. Reads every mark,
 * so the result is the same however often or in whatever order it runs.
 */
export async function rebuildLearner(db: Db, userId: string): Promise<void> {
  await db.tx(async (t) => {
    // One rebuild at a time per student. No row means the account was deleted.
    if (!(await t.one(sql`select id from users where id = ${userId} for update`))) return;
    const marks = await marksFor(t, userId);
    const history = await interviewHistory(t, userId);
    const byTopic = group(marks, (m) => m.topic_id);
    const mastery = [...byTopic].map(([id, rows]) => replayMastery(id, rows.map((r) => ({ mark: r.mark, source: r.source, counts: r.counts, at: r.created_at }))));
    await t.run(sql`delete from topic_mastery where user_id = ${userId}`);
    if (mastery.length) {
      await t.run(sql`insert into topic_mastery (user_id, topic_id, score, level, attempts, last_mark, last_at, due_at) values ${join(
        mastery.map((m) => sql`(${userId}, ${m.topicId}, ${m.score}, ${m.level}, ${m.attempts}, ${m.lastMark}, ${m.lastAt}, ${m.dueAt})`),
      )}`);
    }

    // The written test. Its answers have a table of their own; here only what the class list shows.
    const tests = await t.many<{ percent: number; answered: number; size: number }>(sql`select percent, answered, size from cet_attempts where user_id = ${userId} and kind = 'paper' and finished_at is not null and percent is not null order by finished_at`);
    const written = tests.filter((x) => x.answered * 4 >= x.size).map((x) => x.percent);
    const wrote = await t.many<{ day: string; at: string }>(sql`
      select ((started_at at time zone 'Asia/Kolkata')::date)::text as day, max(coalesce(finished_at, started_at)) as at from cet_attempts
       where user_id = ${userId} and answered > 0 group by 1 order by 1 desc limit 150`);

    const whole = scored(history);
    const weak = mastery.filter((m) => standing(m) === 'weak' && topicById(m.topicId)).sort((a, b) => a.score - b.score).slice(0, 5).map((m) => m.topicId);
    const weakSafety = mastery.filter((m) => standing(m) === 'weak' && topicById(m.topicId)?.safety).length;
    const recent = whole.slice(-10).map((h) => h.percent);
    const full = whole.filter((h) => h.kind === 'mock' || h.kind === 'panel').slice(-2).map((h) => h.percent);
    // Only what is still open: an unsafe answer later put right does not follow a student around.
    const unsafe = [...byTopic.values()].filter((rows) => rows.filter((r) => r.mark !== null).pop()?.unsafe).length;
    const days = [...new Set([...marks.map((m) => indiaDate(Date.parse(m.created_at))), ...wrote.map((w) => w.day)])].sort().reverse().slice(0, 150);
    const s = {
      sessions: history.length,
      practice: marks.filter((m) => m.source === 'practice').length,
      lastAt: [marks[marks.length - 1]?.created_at, wrote[0]?.at].filter((x): x is string => Boolean(x)).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() ?? null,
      last: whole[whole.length - 1]?.percent ?? null,
      average: averageOf(whole),
      benchmarks: json(whole.filter((x) => x.benchmark).map(({ date, percent }) => ({ at: date, percent }))),
    };
    await t.run(sql`
      insert into learner_stats (user_id, sessions_done, practice_done, last_active_at, last_percent, average_percent, benchmarks, weak_topics, safety_flags, active_days, written_done, written_last, written_best, scored_done, recent, full_recent, weak_safety, updated_at)
      values (${userId}, ${s.sessions}, ${s.practice}, ${s.lastAt}, ${s.last}, ${s.average}, ${s.benchmarks}, ${json(weak)}, ${unsafe}, ${days}::text[], ${written.length}, ${written[written.length - 1] ?? null}, ${written.length ? Math.max(...written) : null}, ${whole.length}, ${recent}::int[], ${full}::int[], ${weakSafety}, now())
      on conflict (user_id) do update set sessions_done = excluded.sessions_done, practice_done = excluded.practice_done, last_active_at = excluded.last_active_at,
        last_percent = excluded.last_percent, average_percent = excluded.average_percent, benchmarks = excluded.benchmarks, weak_topics = excluded.weak_topics,
        safety_flags = excluded.safety_flags, active_days = excluded.active_days, written_done = excluded.written_done, written_last = excluded.written_last, written_best = excluded.written_best,
        scored_done = excluded.scored_done, recent = excluded.recent, full_recent = excluded.full_recent, weak_safety = excluded.weak_safety, updated_at = now()`);
  });
}

/** Days in a row with some practice, counting back from today, or from yesterday if today has none yet. */
export function streak(days: readonly string[], today = indiaDate()): number {
  const have = new Set(days);
  let at = Date.parse(`${today}T00:00:00Z`);
  const key = () => new Date(at).toISOString().slice(0, 10);
  if (!have.has(key())) at -= 86_400_000;
  let n = 0;
  while (have.has(key())) {
    n += 1;
    at -= 86_400_000;
  }
  return n;
}
