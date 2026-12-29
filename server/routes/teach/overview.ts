/** The institute at a glance: who needs something, how each batch is doing, what is weak. */

import { Type } from 'typebox';
import { audit, consentOf, inScope, olderThan, scopeOf, type Institute, type Scope } from '../../access.js';
import { and, sql, type Db } from '../../db/index.js';
import { cleanEmail, cleanPhone, line } from '../../lib/contact.js';
import { invalid } from '../../errors.js';
import { DAY, indiaDate } from '../../lib/time.js';
import { seats } from '../../people/roster.js';
import type { App, Services } from '../../services.js';
import { TOPICS, courseWeek } from '../../../shared/learning.js';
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
  if (r.devices_waiting) return { reason: 'device' };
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

const ORDER: Reason[] = ['approve', 'device', 'guardian', 'unsafe', 'fair_play', 'not_started', 'quiet', 'low'];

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
    const [institute, students, batches, topics, activity, places] = await Promise.all([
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
    ]);
    const start = new Map(batches.map((b) => [b.id, b.starts_on]));
    const shown = students.filter((r) => !only || r.batch_id === only);
    const active = shown.filter((r) => r.status === 'active');
    const now = Date.now();
    const week = (r: StudentRow) => r.last_active_at !== null && now - Date.parse(r.last_active_at) < 7 * DAY;
    const averages = active.flatMap((r) => (r.average_percent === null ? [] : [r.average_percent]));
    const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x, 0) / xs.length) : null);
    const days = new Map(activity.map((a) => [a.day, a]));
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
        students: active.length, invited: shown.filter((r) => r.status === 'invited').length, activeThisWeek: active.filter(week).length,
        interviews: shown.reduce((n, r) => n + (r.sessions_done ?? 0), 0), average: mean(averages),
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
        };
      }),
      topics,
      readiness: active.map((r) => ({ id: r.id, name: r.name, average: r.average_percent, ready: readyOf(r) })),
      activity: Array.from({ length: 14 }, (_, i) => {
        const day = indiaDate(now - (13 - i) * DAY);
        const a = days.get(day);
        return { day, interviews: a?.interviews ?? 0, practice: a?.practice ?? 0, students: a?.students ?? 0 };
      }),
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
