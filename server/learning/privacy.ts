/** A person's own data: a full copy, and complete removal. */

import { notErased, type Member } from '../access.js';
import { sql, type Db } from '../db/index.js';
import { conflict } from '../errors.js';

export async function exportUser(db: Db, userId: string): Promise<Record<string, unknown>> {
  const [account, membership, devices, interviews, turns, reports, answers, topics, lessons, comments, notices, camera, usual, form, field, tests, met, sounds, ideas, mind, coach] = await Promise.all([
    db.one(sql`select name, email, phone, created_at, last_login_at from users where id = ${userId}`),
    db.many(sql`select i.name as institute, m.role, m.status, m.name, m.email, m.phone, m.roll_no, m.guardian_name, m.guardian_contact,
                       m.consent_status, m.consent_version, m.consent_at, m.joined_at
                  from members m join institutes i on i.id = m.institute_id where m.user_id = ${userId}`),
    db.many(sql`select label, status, last_seen_at, created_at from devices where user_id = ${userId} order by created_at`),
    db.many(sql`select id, kind, status, counted_at, completed_at, created_at from interviews where user_id = ${userId} order by created_at`),
    db.many(sql`select t.interview_id, t.round, t.seq, t.role, t.text, t.mood, t.created_at from interview_turns t join interviews i on i.id = t.interview_id
                 where i.user_id = ${userId} order by t.created_at, t.seq`),
    db.many(sql`select interview_id, percent, minutes, body, created_at from reports where user_id = ${userId} order by created_at`),
    db.many(sql`select source, question, answer, mark, reason, better, unsafe, corrected_at, created_at from answer_marks where user_id = ${userId} order by created_at`),
    db.many(sql`select topic_id, score, level, attempts, last_at, due_at from topic_mastery where user_id = ${userId}`),
    db.many(sql`select topic_id, read_at from lesson_reads where user_id = ${userId}`),
    db.many(sql`select c.interview_id, c.author_name, c.body, c.created_at from report_comments c join interviews i on i.id = c.interview_id where i.user_id = ${userId}`),
    db.many(sql`select n.interview_id, n.round, n.kind, n.at_ms, n.seconds, n.created_at from interview_notices n join interviews i on i.id = n.interview_id where i.user_id = ${userId} order by n.created_at`),
    db.many(sql`select r.interview_id, r.round, r.watch from interview_rounds r join interviews i on i.id = r.interview_id where i.user_id = ${userId} and r.watch is not null`),
    db.one(sql`select usual, updated_at from usuals where user_id = ${userId}`),
    db.one(sql`select data, updated_at from candidate_forms where user_id = ${userId}`),
    db.many(sql`select company, company_name, held_on, stage, outcome, questions, notes, created_at from field_reports where user_id = ${userId} order by held_on`),
    db.many(sql`select what, kind, started_at, finished_at, size, answered, percent, result, answers, case when finished_at is not null then items end as items from cet_attempts where user_id = ${userId} order by started_at`),
    db.many(sql`select question_id, topic_id, times, rights, last, last_at from cet_met where user_id = ${userId} order by last_at`),
    // The sound itself can be heard in each report. Here is what there is of it.
    db.many(sql`select s.interview_id, s.turn_id, s.ms, s.created_at from answer_sounds s join interviews i on i.id = s.interview_id where i.user_id = ${userId} order by s.created_at`),
    db.many(sql`select topic_id, name, strength, note, quote, keep, times, dismissed, first_at, last_at from learner_ideas where user_id = ${userId} order by topic_id, name`),
    db.one(sql`select brief, message, habits, focus, pattern, log, updated_at from learner_minds where user_id = ${userId}`),
    db.many(sql`select topic_id, idea, mode, steps, done_at, created_at from coach_sessions where user_id = ${userId} order by created_at`),
  ]);
  return { exportedAt: new Date().toISOString(), account, membership, devices, interviews, transcripts: turns, reports, answers, topics, lessons, comments, fairPlay: { notices, camera }, usualVoiceAndFace: usual, form, realInterviews: field, recordings: sounds, writtenTests: tests, writtenQuestions: met, learningMap: { ideas, summary: mind, coach } };
}

/** Who did it, in the log, once their name is gone. */
export const FORMER = 'Former member';

/**
 * Removes the person. Everything they made goes with the account; the roster
 * entry stays without a name, so that staff can see that somebody has gone.
 */
export async function eraseUser(db: Db, userId: string, called = FORMER): Promise<void> {
  await db.tx(async (t) => {
    await t.run(sql`update audit_log set actor_name = ${called}, ip = '' where actor_id = ${userId}`);
    await t.run(sql`update audit_log set detail = '{}'::jsonb where member_id in (select id from members where user_id = ${userId})`);
    await t.run(sql`update report_comments set author_name = 'Former teacher' where author_id = ${userId}`);
    await t.run(sql`delete from invites where member_id in (select id from members where user_id = ${userId})`);
    await t.run(sql`update members set status = 'left', left_at = coalesce(left_at, now()), erased_at = now(), user_id = null, name = 'Deleted account', email = null, phone = null,
      roll_no = '', guardian_name = null, guardian_contact = null, consent_by = null, notes = '', request = null, updated_at = now() where user_id = ${userId}`);
    // Sessions, devices, interviews, answers, marks, reports and usage all cascade.
    await t.run(sql`delete from users where id = ${userId}`);
  });
}

/**
 * The same, asked for by the institute. Only once they have left, and only when
 * the account was never used anywhere else: the rest is not this institute's.
 */
export async function eraseMember(db: Db, m: Member): Promise<void> {
  notErased(m);
  if (m.status !== 'left') throw conflict('Mark them as left first.');
  await db.tx(async (t) => {
    // Never joined: there is nothing but the entry on the list.
    if (!m.user_id) {
      await t.run(sql`update audit_log set detail = '{}'::jsonb where member_id = ${m.id}`);
      await t.run(sql`delete from members where id = ${m.id}`);
      return;
    }
    const elsewhere = await t.one(sql`
      select 1 as ok from users u where u.id = ${m.user_id}
         and (u.platform_role is not null or exists (select 1 from members x where x.user_id = u.id and x.institute_id <> ${m.institute_id}))`);
    if (elsewhere) throw conflict('Their account is not only with you, so only they can delete it, under Settings.');
    await eraseUser(t, m.user_id);
  });
}
