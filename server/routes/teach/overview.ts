/** The institute at a glance: who needs something, how each batch is doing, what is weak. */

import { Type } from 'typebox';
import { audit, consentOf, inScope, olderThan, scopeOf, type Institute, type Scope } from '../../access.js';
import { and, sql, type Db } from '../../db/index.js';
import { cleanEmail, cleanPhone, line } from '../../lib/contact.js';
import { invalid } from '../../errors.js';
import { DAY, indiaDate } from '../../lib/time.js';
import { seats } from '../../people/roster.js';
import type { App, Services } from '../../services.js';
import { TOPICS, courseWeek, type SessionKind } from '../../../shared/learning.js';
import { SUBJECT_NAME, SUBJECTS, type Subject } from '../../../shared/cet/papers.js';
import { cetTopic } from '../../../shared/cet/topics.js';
import { summarizeDelivery, type Mood } from '../../../shared/mood.js';
import { FAIR_PLAY } from '../../../shared/watch.js';
import { InstituteQuery, Maybe, Text, Uuid } from '../schemas.js';
import { listStudents, readyOf, type StudentRow } from './students.js';
import type * as V from '../../../shared/views.js';

/** Days without any practice before a teacher is told. */
const QUIET_DAYS = 5;
const LOW_AVERAGE = 45;

export type Reason = V.AttentionReason;

/** The most useful thing to know about a student right now, or null. */
export function reasonFor(r: StudentRow, startsOn: string | null, now = Date.now()): { reason: Reason; days?: number } | null {
  if (r.status === 'requested') return { reason: 'approve' };
  if (r.status !== 'active') return null;
  if (consentOf(r) === 'guardian_pending') return { reason: 'guardian' };
  if (r.safety_flags) return { reason: 'unsafe' };
  if (r.to_look_at) return { reason: 'fair_play' };
  const begun = startsOn && startsOn <= indiaDate(now);
  if (!begun) return null;
  const since = Math.floor((now - Math.max(Date.parse(startsOn), Date.parse(r.joined_at ?? r.created_at))) / DAY);
  if (!r.last_active_at) return since >= 2 ? { reason: 'not_started', days: since } : null;
  const quiet = Math.floor((now - Date.parse(r.last_active_at)) / DAY);
  if (quiet >= QUIET_DAYS) return { reason: 'quiet', days: quiet };
  if ((r.sessions_done ?? 0) >= 3 && (r.average_percent ?? 100) < LOW_AVERAGE) return { reason: 'low' };
  return null;
}

const ORDER: Reason[] = ['approve', 'guardian', 'unsafe', 'fair_play', 'not_started', 'quiet', 'low'];

/** How a group stands on every topic. */
export async function topicStandings(db: Db, scope: Scope, batchId?: string) {
  const rows = await db.many<{ topic_id: string; students: number; weak: number; score: number }>(sql`
    select t.topic_id, count(*)::int as students, count(*) filter (where t.score < 0.5)::int as weak, avg(t.score)::float8 as score
      from topic_mastery t join members m on m.user_id = t.user_id
     where m.role = 'student' and m.status = 'active' and t.attempts > 0 and ${inScope(scope)} ${batchId ? sql`and m.batch_id = ${batchId}` : sql``}
     group by t.topic_id`);
  const by = new Map(rows.map((r) => [r.topic_id, r]));
  return TOPICS.flatMap((t) => {
    const r = by.get(t.id);
    return r ? [{ id: t.id, name: t.name, round: t.round, safety: t.safety, students: r.students, weak: r.weak, percent: Math.round(r.score * 100) }] : [];
  });
}

export function overviewRoutes(app: App, s: Services): void {
  const { db } = s;

  app.get('/teach/overview', { config: { gate: 'staff', limit: 'staffRead' }, schema: { querystring: Type.Object({ ...InstituteQuery.properties, batch: Maybe(Uuid) }) } }, async (req): Promise<V.TeachOverview> => {
    const scope = await scopeOf(db, req);
    const only = req.query.batch;
    const one = only ? sql`and m.batch_id = ${only}` : sql``;
    const [institute, students, batches, topics, activity, places, scoreWindow, recentInterviews, openAssignments, cetTopics, moodRows] = await Promise.all([
      db.one<Institute>(sql`select * from institutes where id = ${scope.instituteId}`),
      listStudents(db, scope),
      db.many<{ id: string; name: string; course: string | null; starts_on: string; ends_on: string }>(sql`
        select id, name, course, starts_on, ends_on from batches where institute_id = ${scope.instituteId} and archived_at is null
          ${scope.batches ? sql`and id = any(${scope.batches}::uuid[])` : sql``} order by starts_on desc, name`),
      topicStandings(db, scope, only),
      db.many<{ day: string; interviews: number; practice: number; students: number }>(sql`
        select ((a.created_at at time zone 'Asia/Kolkata')::date)::text as day, count(distinct a.interview_id)::int as interviews,
               count(*) filter (where a.source = 'practice')::int as practice, count(distinct a.user_id)::int as students
          from answer_marks a join members m on m.user_id = a.user_id and m.institute_id = a.institute_id
         where m.role = 'student' and ${inScope(scope)} ${one} and a.created_at > now() - interval '15 days' group by 1 order by 1`),
      seats(db, scope.instituteId),
      db.one<{ cur_avg: number | null; cur_n: number; prev_avg: number | null; prev_n: number }>(sql`
        select avg(r.percent) filter (where i.counted_at >= now() - interval '14 days')::float8 as cur_avg,
               count(*) filter (where i.counted_at >= now() - interval '14 days')::int as cur_n,
               avg(r.percent) filter (where i.counted_at < now() - interval '14 days')::float8 as prev_avg,
               count(*) filter (where i.counted_at < now() - interval '14 days')::int as prev_n
          from interviews i
          join reports r on r.interview_id = i.id
          join members m on m.user_id = i.user_id and m.institute_id = i.institute_id
         where m.role = 'student' and m.status = 'active' and ${inScope(scope)} ${one}
           and i.retake_of is null and i.counted_at >= now() - interval '28 days' and r.percent is not null`),
      db.many<{
        id: string; student_id: string; student_name: string; batch_name: string | null;
        kind: SessionKind | null; company: string | null; counted_at: string; percent: number | null;
        unsafe: number; fair_play: 'clear' | 'look' | 'seen' | null; benchmark: boolean | null;
      }>(sql`
        select i.id, m.id as student_id, m.name as student_name, b.name as batch_name,
               i.kind, i.plan->>'company' as company, i.counted_at, r.percent,
               i.fair_play, (i.plan->>'benchmark')::boolean as benchmark,
               (select count(*)::int from answer_marks a where a.interview_id = i.id and a.unsafe) as unsafe
          from interviews i
          join members m on m.user_id = i.user_id and m.institute_id = i.institute_id
          left join batches b on b.id = m.batch_id
          left join reports r on r.interview_id = i.id
         where m.role = 'student' and m.status <> 'left' and ${inScope(scope)} ${one}
           and i.counted_at is not null and i.retake_of is null
         order by i.counted_at desc limit 8`),
      db.many<{ id: string; title: string; batch_name: string | null; due_on: string; people: number; done: number }>(sql`
        select a.id, a.title, b.name as batch_name, a.due_on,
               (select count(*)::int from members m where m.institute_id = a.institute_id and m.role = 'student' and m.status in ('active','paused','invited') and (m.batch_id = a.batch_id or m.id = any(a.member_ids))) as people,
               (select count(*)::int from assignment_done d join members m on m.user_id = d.user_id and m.status in ('active','paused') where d.assignment_id = a.id) as done
          from assignments a left join batches b on b.id = a.batch_id
         where a.institute_id = ${scope.instituteId} and a.closed_at is null
           ${only
             ? sql`and (a.batch_id = ${only} or exists (select 1 from members x where x.id = any(a.member_ids) and x.batch_id = ${only}))`
             : scope.batches
               ? sql`and (a.batch_id = any(${scope.batches}::uuid[]) or exists (select 1 from members x where x.id = any(a.member_ids) and x.batch_id = any(${scope.batches}::uuid[])))`
               : sql``}
         order by a.due_on asc, a.created_at desc limit 20`),
      db.many<{ topic_id: string; right: number; wrong: number }>(sql`
        select k.topic_id, count(*) filter (where k.last)::int as "right", count(*) filter (where not k.last)::int as wrong
          from cet_met k join members m on m.user_id = k.user_id
         where m.role = 'student' and m.status = 'active' and ${inScope(scope)} ${one} and k.last is not null
         group by k.topic_id`),
      db.many<{ mood: Mood | null }>(sql`
        select t.mood
          from interview_turns t
          join interviews i on i.id = t.interview_id
          join members m on m.user_id = i.user_id and m.institute_id = i.institute_id
         where m.role = 'student' and m.status = 'active' and ${inScope(scope)} ${one}
           and t.role = 'candidate' and t.mood is not null and i.counted_at >= now() - interval '30 days'
         order by t.created_at desc limit 400`),
    ]);
    const start = new Map(batches.map((b) => [b.id, b.starts_on]));
    const shown = students.filter((r) => !only || r.batch_id === only);
    const active = shown.filter((r) => r.status === 'active');
    const now = Date.now();
    const todayIst = indiaDate(now);
    const week = (r: StudentRow) => r.last_active_at !== null && now - Date.parse(r.last_active_at) < 7 * DAY;
    const averages = active.flatMap((r) => (r.average_percent === null ? [] : [r.average_percent]));
    const writtenScores = active.flatMap((r) => (r.written_last === null ? [] : [r.written_last]));
    const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x, 0) / xs.length) : null);
    const days = new Map(activity.map((a) => [a.day, a]));
    const activitySeries = Array.from({ length: 14 }, (_, i) => {
      const day = indiaDate(now - (13 - i) * DAY);
      const a = days.get(day);
      return { day, interviews: a?.interviews ?? 0, practice: a?.practice ?? 0, students: a?.students ?? 0 };
    });
    const last7 = activitySeries.slice(-7);
    const averageDelta =
      scoreWindow && scoreWindow.cur_n >= 2 && scoreWindow.prev_n >= 2 && scoreWindow.cur_avg !== null && scoreWindow.prev_avg !== null
        ? Math.round(scoreWindow.cur_avg - scoreWindow.prev_avg)
        : null;

    const rounds = (['technical', 'core', 'hr'] as const).map((round) => {
      const own = topics.filter((t) => t.round === round);
      const weighted = own.reduce((s, t) => s + t.percent * t.students, 0);
      const weight = own.reduce((s, t) => s + t.students, 0);
      return {
        round,
        percent: weight > 0 ? Math.round(weighted / weight) : null,
        students: own.reduce((m, t) => Math.max(m, t.students), 0),
        weak: own.filter((t) => t.weak > 0 && t.weak >= t.students / 2).length,
        topics: own.length,
      };
    });

    const subjectTotals = new Map<Subject, { right: number; wrong: number }>();
    for (const row of cetTopics) {
      const subject = cetTopic(row.topic_id)?.subject;
      if (!subject) continue;
      const cur = subjectTotals.get(subject) ?? { right: 0, wrong: 0 };
      cur.right += row.right;
      cur.wrong += row.wrong;
      subjectTotals.set(subject, cur);
    }
    const weakestSubject = SUBJECTS
      .flatMap((id) => {
        const s = subjectTotals.get(id);
        if (!s || s.right + s.wrong < 5) return [];
        return [{ id, name: SUBJECT_NAME[id], percent: Math.round((s.right / (s.right + s.wrong)) * 100) }];
      })
      .sort((a, b) => a.percent - b.percent)[0] ?? null;

    const writtenAverage = mean(writtenScores);
    const assignmentsDone = openAssignments.reduce((s, a) => s + a.done, 0);
    const assignmentsTotal = openAssignments.reduce((s, a) => s + a.people, 0);

    return {
      institute: {
        id: institute!.id, name: institute!.name, status: institute!.status, maxDevices: institute!.max_devices, dailySessions: institute!.daily_sessions, totalSessions: institute!.total_sessions,
        contactName: institute!.contact_name, contactPhone: institute!.contact_phone, contactEmail: institute!.contact_email,
        fairPlay: institute!.fair_play, moods: institute!.moods, keepSound: institute!.keep_sound,
      },
      canManage: scope.manage,
      seesAll: scope.batches === null,
      seats: places,
      totals: {
        students: active.length,
        invited: shown.filter((r) => r.status === 'invited').length,
        activeThisWeek: active.filter(week).length,
        interviews: shown.reduce((n, r) => n + (r.sessions_done ?? 0), 0),
        average: mean(averages),
        averageDelta,
        interviewsThisWeek: last7.reduce((n, d) => n + d.interviews, 0),
        practiceThisWeek: last7.reduce((n, d) => n + d.practice, 0),
        writtenAverage,
        writtenStudents: writtenScores.length,
        unsafeOpen: active.reduce((n, r) => n + (r.safety_flags ?? 0), 0),
        fairPlayOpen: active.filter((r) => (r.to_look_at ?? 0) > 0).length,
      },
      attention: shown
        .flatMap((r) => {
          const why = reasonFor(r, r.batch_id ? start.get(r.batch_id) ?? null : null, now);
          return why ? [{ id: r.id, name: r.name || r.request?.name || 'No name', batchId: r.batch_id, ...why }] : [];
        })
        .sort((a, b) => ORDER.indexOf(a.reason) - ORDER.indexOf(b.reason) || (b.days ?? 0) - (a.days ?? 0) || a.name.localeCompare(b.name)),
      batches: batches.map((b) => {
        const own = students.filter((r) => r.batch_id === b.id);
        const on = own.filter((r) => r.status === 'active');
        return {
          id: b.id, name: b.name, course: b.course, startsOn: b.starts_on, endsOn: b.ends_on, week: courseWeek(b.starts_on, now + 5.5 * 3_600_000),
          students: on.length, waiting: own.filter((r) => r.status === 'requested').length, activeThisWeek: on.filter(week).length,
          average: mean(on.flatMap((r) => (r.average_percent === null ? [] : [r.average_percent]))),
          ready: on.filter((r) => readyOf(r).state === 'ready').length,
          unsafe: on.reduce((n, r) => n + (r.safety_flags ?? 0), 0),
        };
      }),
      topics,
      rounds,
      recentInterviews: recentInterviews.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        studentName: r.student_name,
        batchName: r.batch_name,
        kind: r.kind,
        company: r.company,
        date: r.counted_at,
        percent: r.percent,
        unsafe: r.unsafe,
        fairPlay: r.fair_play,
        benchmark: r.benchmark === true,
      })),
      assignments: {
        open: openAssignments.length,
        overdue: openAssignments.filter((a) => a.due_on < todayIst).length,
        done: assignmentsDone,
        total: assignmentsTotal,
        items: openAssignments.slice(0, 5).map((a) => ({
          id: a.id,
          title: a.title,
          batchName: a.batch_name,
          dueOn: a.due_on,
          overdue: a.due_on < todayIst,
          done: a.done,
          people: a.people,
        })),
      },
      written: {
        students: writtenScores.length,
        average: writtenAverage,
        weakestSubject,
      },
      delivery: summarizeDelivery(moodRows),
      readiness: active.map((r) => ({ id: r.id, name: r.name, average: r.average_percent, ready: readyOf(r) })),
      activity: activitySeries,
    };
  });

  app.patch('/teach/institute', {
    config: { gate: 'owner', limit: 'staffWrite' },
    schema: { querystring: InstituteQuery, body: Type.Object({ contactName: Text(120), contactPhone: Text(40), contactEmail: Text(254) }) },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    const phone = b.contactPhone.trim() ? cleanPhone(b.contactPhone) : '';
    const email = b.contactEmail.trim() ? cleanEmail(b.contactEmail) : '';
    if (phone === null) throw invalid('Enter a ten digit mobile number.', 'contactPhone');
    if (email === null) throw invalid('That email address does not look right.', 'contactEmail');
    await db.run(sql`update institutes set contact_name = ${line(b.contactName, 120)}, contact_phone = ${phone}, contact_email = ${email}, updated_at = now() where id = ${scope.instituteId}`);
    await audit(db, req, { action: 'institute.contact', instituteId: scope.instituteId });
    return { saved: true };
  });

  /** What the fair play check watches. For interviews that begin from now on. */
  app.put('/teach/fair-play', {
    config: { gate: 'owner', limit: 'staffWrite' },
    schema: { querystring: InstituteQuery, body: Type.Object({ level: Type.Union(FAIR_PLAY.map((l) => Type.Literal(l))) }) },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const { level } = req.body;
    await db.run(sql`update institutes set fair_play = ${level}, updated_at = now() where id = ${scope.instituteId}`);
    await audit(db, req, { action: 'institute.fair_play', instituteId: scope.instituteId, detail: { level } });
    return { saved: true };
  });

  /** Whether the interviewer notices how students come across. For interviews that begin from now on. */
  app.put('/teach/moods', {
    config: { gate: 'owner', limit: 'staffWrite' },
    schema: { querystring: InstituteQuery, body: Type.Object({ on: Type.Boolean() }) },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const { on } = req.body;
    await db.run(sql`update institutes set moods = ${on}, updated_at = now() where id = ${scope.instituteId}`);
    await audit(db, req, { action: on ? 'institute.moods_on' : 'institute.moods_off', instituteId: scope.instituteId });
    return { saved: true };
  });

  /** Whether the sound of answers in full interviews is kept for a month. For interviews that begin from now on. */
  app.put('/teach/sound', {
    config: { gate: 'owner', limit: 'staffWrite' },
    schema: { querystring: InstituteQuery, body: Type.Object({ on: Type.Boolean() }) },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const { on } = req.body;
    await db.run(sql`update institutes set keep_sound = ${on}, updated_at = now() where id = ${scope.instituteId}`);
    await audit(db, req, { action: on ? 'institute.sound_on' : 'institute.sound_off', instituteId: scope.instituteId });
    return { saved: true };
  });

  /** What staff and students did, newest first. */
  app.get('/teach/log', {
    config: { gate: 'owner', limit: 'staffRead' },
    schema: { querystring: Type.Object({ ...InstituteQuery.properties, before: Maybe(Uuid) }) },
  }, async (req): Promise<V.LogPage> => {
    const scope = await scopeOf(db, req);
    const rows = await db.many<{ id: string; action: string; actor_name: string; detail: Record<string, unknown>; created_at: string; member: string | null; student_id: string | null }>(sql`
      select l.id, l.action, l.actor_name, l.detail, l.created_at, m.name as member, case when m.role = 'student' then m.id end as student_id from audit_log l left join members m on m.id = l.member_id
       where ${and([sql`l.institute_id = ${scope.instituteId}`, ...(req.query.before ? [olderThan(req.query.before)] : [])])} order by l.created_at desc, l.id desc limit 101`);
    const items = rows.slice(0, 100);
    return {
      items: items.map((r) => ({ id: r.id, action: r.action, by: r.actor_name, about: r.member, studentId: r.student_id, detail: r.detail, at: r.created_at })),
      next: rows.length > 100 ? items[items.length - 1]!.id : null,
    };
  });
}
