/** Work a teacher sets: an interview, a number of practice answers, a lesson to read, or a written test. */

import { sql, type Db } from '../db/index.js';
import type { CourseKind } from '../../shared/learning.js';

export interface AssignmentRow {
  id: string;
  institute_id: string;
  batch_id: string | null;
  member_ids: string[];
  title: string;
  note: string;
  type: 'interview' | 'practice' | 'lesson' | 'test';
  kind: CourseKind | null;
  /** The company room it is to be held in. */
  company: string | null;
  amount: number | null;
  /** For a test: what is to be taken, as in cet_attempts.what. */
  paper: string | null;
  topic_id: string | null;
  due_on: string;
  created_by: string | null;
  created_at: string;
  closed_at: string | null;
}

/** Work set for this student and still open, soonest first. */
export const openAssignments = (db: Db, userId: string): Promise<Array<AssignmentRow & { done_at: string | null; so_far: number }>> =>
  db.many(sql`
    select a.*, d.done_at,
           case when a.type = 'practice' then (select count(*)::int from answer_marks k
             where k.user_id = ${userId} and k.source = 'practice' and k.created_at >= a.created_at and (a.topic_id is null or k.topic_id = a.topic_id)) else 0 end as so_far
      from members m
      join assignments a on a.institute_id = m.institute_id and (a.batch_id = m.batch_id or m.id = any(a.member_ids))
      left join assignment_done d on d.assignment_id = a.id and d.user_id = ${userId}
     where m.user_id = ${userId} and m.status = 'active' and a.closed_at is null
       and (d.done_at is null or d.done_at > now() - interval '7 days')
     order by a.due_on, a.created_at`);

/**
 * Marks off anything this student has now finished. Called after a report, a
 * practice answer and a lesson; repeating it changes nothing.
 */
export async function settleAssignments(db: Db, userId: string, interview?: { id: string; kind: string | null; assignment_id: string | null; counted_at: string | null }): Promise<number> {
  const open = (await openAssignments(db, userId)).filter((a) => !a.done_at);
  if (!open.length) return 0;
  const read = open.some((a) => a.type === 'lesson')
    ? new Set((await db.many<{ topic_id: string }>(sql`select topic_id from lesson_reads where user_id = ${userId}`)).map((r) => r.topic_id))
    : new Set<string>();
  // A test counts when it was begun after it was set, and at least a quarter of it was answered.
  const tests = open.some((a) => a.type === 'test')
    ? await db.many<{ id: string; what: string; started_at: string }>(sql`select id, what, started_at from cet_attempts where user_id = ${userId} and finished_at is not null and answered * 4 >= size
        and what = any(${open.flatMap((a) => (a.paper ? [a.paper] : []))}::text[]) order by started_at`)
    : [];
  let n = 0;
  for (const a of open) {
    const viaInterview = a.type === 'interview' && interview && interview.counted_at
      // Started from the assignment, or the same kind of interview done after it was set.
      && (interview.assignment_id === a.id || (!a.topic_id && !a.company && interview.kind === a.kind && Date.parse(interview.counted_at) >= Date.parse(a.created_at)));
    const test = a.type === 'test' ? tests.find((x) => x.what === a.paper && Date.parse(x.started_at) >= Date.parse(a.created_at)) : undefined;
    const done = viaInterview || test !== undefined || (a.type === 'practice' && a.so_far >= (a.amount ?? 1)) || (a.type === 'lesson' && a.topic_id !== null && read.has(a.topic_id));
    if (!done) continue;
    n += await db.run(sql`insert into assignment_done (assignment_id, user_id, interview_id, attempt_id) values (${a.id}, ${userId}, ${viaInterview ? interview!.id : null}, ${test?.id ?? null}) on conflict do nothing`);
  }
  return n;
}
