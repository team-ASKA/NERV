/** Students: the list, one student, adding, importing, moving, pausing, links, devices, export. */

import { ideaView, loadIdeas, loadMind, mindView } from '../../learning/mind.js';
import { Type } from 'typebox';
import { audit, batchIn, consentOf, inScope, ownsSignIn, scopeOf, stillHere, studentIn, who, type Member, type Scope } from '../../access.js';
import { eraseMember } from '../../learning/privacy.js';
import { issueLink } from '../../auth/accounts.js';
import { describeAgent } from '../../auth/sessions.js';
import { and, sql, type Db } from '../../db/index.js';
import { ApiError, conflict, invalid, notFound } from '../../errors.js';
import { block, cleanEmail, cleanPhone, line } from '../../lib/contact.js';
import { toCsv } from '../../../shared/csv.js';
import { courseTopics, courseWeek, standing, topicById, type SessionKind } from '../../../shared/learning.js';
import { readiness } from '../../../shared/ready.js';
import { courseById } from '../../../shared/syllabus.js';
import { loadMastery } from '../../learning/record.js';
import { reportStatus, type JobStatus } from '../../learning/reports.js';
import { addPeople, approve, makeInvite, reject, seats, setContact, setStatus } from '../../people/roster.js';
import type { App, Services } from '../../services.js';
import { PAST, pastView } from '../cet.js';
import { IdParams, InstituteQuery, Maybe, Text, Uuid } from '../schemas.js';
import type * as V from '../../../shared/views.js';

const RESET_HOURS = 24;
/** What the log names when it changes. Private notes are not mentioned. */
const EDITABLE = ['name', 'email', 'phone', 'rollNo', 'batchId', 'course', 'guardianName', 'guardianContact'] as const;

const PersonRow = Type.Object({
  name: Maybe(Text(200)),
  email: Maybe(Text(254)),
  phone: Maybe(Text(40)),
  rollNo: Maybe(Text(60)),
  course: Maybe(Text(40)),
  guardianName: Maybe(Text(200)),
  guardianContact: Maybe(Text(200)),
});

export interface StudentRow extends Member {
  batch_name: string | null;
  sessions_done: number | null;
  practice_done: number | null;
  last_active_at: string | null;
  last_percent: number | null;
  average_percent: number | null;
  benchmarks: Array<{ at: string; percent: number }> | null;
  weak_topics: string[] | null;
  safety_flags: number | null;
  written_done: number | null;
  written_last: number | null;
  written_best: number | null;
  scored_done: number | null;
  recent: number[] | null;
  full_recent: number[] | null;
  weak_safety: number | null;
  /** Lately, interviews in which something stood out that no teacher has looked at. */
  to_look_at: number;
  devices_waiting: number;
  link_until: string | null;
}

/** Everything a class list shows, in one query. Someone who has left took their record along: only their name stays. */
export const listStudents = (db: Db, s: Scope): Promise<StudentRow[]> =>
  db.many<StudentRow>(sql`
    select m.*, b.name as batch_name, st.sessions_done, st.practice_done, st.last_active_at, st.last_percent, st.average_percent,
           st.benchmarks, st.weak_topics, st.safety_flags, st.written_done, st.written_last, st.written_best, st.scored_done, st.recent, st.full_recent, st.weak_safety,
           (select count(*)::int from interviews i where i.user_id = m.user_id and i.institute_id = m.institute_id and i.fair_play = 'look' and i.counted_at > now() - interval '14 days' and m.status <> 'left') as to_look_at,
           (select count(*)::int from devices d where d.user_id = m.user_id and d.status = 'pending' and m.status <> 'left') as devices_waiting,
           (select max(v.expires_at) from invites v where v.member_id = m.id and v.redeemed_at is null and v.revoked_at is null and v.expires_at > now()) as link_until
      from members m
      left join batches b on b.id = m.batch_id
      left join learner_stats st on st.user_id = m.user_id and m.status <> 'left'
     where m.role = 'student' and ${inScope(s)}
     order by lower(m.name), m.id`);

/** What someone waiting for approval said about themselves. */
const requestView = (m: Member): V.JoinRequest | null =>
  m.status === 'requested'
    ? { name: m.request?.name ?? '', phone: m.request?.phone ?? null, email: m.request?.email ?? null, rollNo: m.request?.rollNo ?? '', listed: m.request?.listed === true }
    : null;

type ReadyRow = Partial<Pick<StudentRow, 'recent' | 'scored_done' | 'full_recent' | 'safety_flags' | 'weak_safety'>> | null;
export const readyOf = (r: ReadyRow) =>
  readiness({ recent: r?.recent ?? [], scored: r?.scored_done ?? 0, full: r?.full_recent ?? [], unsafe: r?.safety_flags ?? 0, weakSafety: r?.weak_safety ?? 0 });
const READY_WORD = { ready: 'Ready', on_the_way: 'On the way', stuck: 'Stuck', early: 'Too early to say' };

export const studentView = (r: StudentRow): V.StudentLine => ({
  id: r.id,
  name: r.name,
  email: r.email,
  phone: r.phone,
  rollNo: r.roll_no,
  status: r.status,
  erased: r.erased_at !== null,
  batchId: r.batch_id,
  course: r.course,
  consent: consentOf(r),
  hasNotes: r.notes !== '',
  deviceWaiting: r.devices_waiting > 0,
  linkUntil: r.link_until,
  request: requestView(r),
  joinedAt: r.joined_at,
  sessions: r.sessions_done ?? 0,
  practice: r.practice_done ?? 0,
  lastActiveAt: r.last_active_at,
  average: r.average_percent,
  last: r.last_percent,
  benchmarks: r.benchmarks ?? [],
  weakTopics: (r.weak_topics ?? []).map((t) => topicById(t)?.name ?? t),
  safetyFlags: r.safety_flags ?? 0,
  written: { done: r.written_done ?? 0, last: r.written_last, best: r.written_best },
  ready: r.status === 'active' || r.status === 'paused' ? readyOf(r) : null,
});

export function studentRoutes(app: App, s: Services): void {
  const { db } = s;
  const read = { gate: 'staff', limit: 'staffRead' } as const;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;
  const bulk = { gate: 'staff', limit: 'bulk' } as const;

  app.get('/teach/students', { config: read, schema: { querystring: InstituteQuery } }, async (req): Promise<V.StudentList> => {
    const scope = await scopeOf(db, req);
    const [rows, places] = await Promise.all([listStudents(db, scope), seats(db, scope.instituteId)]);
    return { students: rows.map(studentView), seats: places };
  });

  /** Adds one or many. With dryRun it only reports what would happen, for the import preview. */
  app.post('/teach/students', {
    config: bulk,
    bodyLimit: 1024 * 1024,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({ people: Type.Array(PersonRow, { minItems: 1, maxItems: 500 }), batchId: Type.Union([Uuid, Type.Null()]), dryRun: Maybe(Type.Boolean()) }),
    },
  }, async (req, reply): Promise<V.AddResult> => {
    const scope = await scopeOf(db, req);
    const { people, batchId, dryRun } = req.body;
    if (batchId) await batchIn(db, scope, batchId);
    else if (scope.batches) throw invalid('Choose one of your batches.', 'batchId');
    const done = await addPeople(db, people, { instituteId: scope.instituteId, role: 'student', batchId, createdBy: who(req).user.id, invite: true, dryRun });
    if (!dryRun && done.added.length) {
      await audit(db, req, { action: 'students.added', instituteId: scope.instituteId, detail: { count: done.added.length, batchId } });
      reply.status(201);
    }
    return done;
  });

  app.get('/teach/students/export', { config: { gate: 'staff', limit: 'export' }, schema: { querystring: InstituteQuery } }, async (req, reply) => {
    const scope = await scopeOf(db, req);
    const rows = await listStudents(db, scope);
    await audit(db, req, { action: 'students.exported', instituteId: scope.instituteId, detail: { count: rows.length } });
    reply.header('content-disposition', 'attachment; filename="students.csv"').type('text/csv; charset=utf-8');
    // The first character tells Excel the file is UTF-8, so names in any script survive.
    return `\ufeff${toCsv(
      ['Name', 'Roll number', 'Mobile', 'Email', 'Batch', 'Status', 'Consent', 'Guardian', 'Guardian contact', 'Readiness', 'Interviews', 'Practice answers', 'Average %', 'Latest %', 'Written papers', 'Latest written %', 'Best written %', 'Last active', 'Weak topics', 'Unsafe answers open'],
      rows.map((r) => {
        const v = studentView(r);
        return [v.name, v.rollNo, v.phone, v.email, r.batch_name, v.status, v.consent, r.guardian_name, r.guardian_contact, v.ready && READY_WORD[v.ready.state], v.sessions, v.practice, v.average, v.last, v.written.done, v.written.last, v.written.best, v.lastActiveAt?.slice(0, 10), v.weakTopics.join('; '), v.safetyFlags];
      }),
    )}`;
  });

  app.get('/teach/students/:id', { config: read, schema: { params: IdParams, querystring: InstituteQuery } }, async (req): Promise<V.StudentDetail> => {
    const scope = await scopeOf(db, req);
    const m = await studentIn(db, scope, req.params.id);
    const uid = m.status === 'left' ? null : m.user_id;
    const [batch, stats, mastery, interviews, devices, sessions, timeline, lessons, assignments, tests, mind, ideas] = await Promise.all([
      m.batch_id ? db.one<{ id: string; name: string; course: string | null; starts_on: string }>(sql`select id, name, course, starts_on from batches where id = ${m.batch_id}`) : null,
      uid ? db.one<{ sessions_done: number; practice_done: number; average_percent: number | null; last_percent: number | null; last_active_at: string | null; benchmarks: Array<{ at: string; percent: number }>; safety_flags: number; written_done: number; written_last: number | null; written_best: number | null; scored_done: number; recent: number[]; full_recent: number[]; weak_safety: number }>(sql`select * from learner_stats where user_id = ${uid}`) : null,
      uid ? loadMastery(db, uid) : new Map(),
      uid
        ? db.many<{ id: string; kind: SessionKind | null; company: string | null; status: string; counted_at: string; written: boolean; percent: number | null; job: JobStatus | null; answered: number; unsafe: number; benchmark: boolean | null; comments: number; fair_play: 'clear' | 'look' | 'seen' | null }>(sql`
            select i.id, i.kind, i.plan->>'company' as company, i.status, i.counted_at, i.fair_play, r.interview_id is not null as written, r.percent, j.status as job, (i.plan->>'benchmark')::boolean as benchmark,
                   (select count(*)::int from answer_marks a where a.interview_id = i.id) as answered,
                   (select count(*)::int from answer_marks a where a.interview_id = i.id and a.unsafe) as unsafe,
                   (select count(*)::int from report_comments c where c.interview_id = i.id) as comments
              from interviews i left join reports r on r.interview_id = i.id left join jobs j on j.kind = 'report' and j.key = i.id::text
             where i.user_id = ${uid} and i.institute_id = ${m.institute_id} and i.counted_at is not null and i.retake_of is null
             order by i.counted_at desc limit 200`)
        : [],
      uid ? db.many<{ id: string; label: string; status: V.DeviceStatus; last_seen_at: string | null; created_at: string }>(sql`select id, label, status, last_seen_at, created_at from devices where user_id = ${uid} order by created_at desc`) : [],
      uid ? db.many<{ user_agent: string; last_seen_at: string }>(sql`select user_agent, last_seen_at from auth_sessions where user_id = ${uid} and expires_at > now() order by last_seen_at desc limit 10`) : [],
      db.many<{ action: string; actor_name: string; detail: Record<string, unknown>; created_at: string }>(sql`select action, actor_name, detail, created_at from audit_log where member_id = ${m.id} order by created_at desc limit 60`),
      uid ? db.many<{ topic_id: string }>(sql`select topic_id from lesson_reads where user_id = ${uid}`) : [],
      db.many<{ id: string; title: string; due_on: string; done_at: string | null }>(sql`
        select a.id, a.title, a.due_on, d.done_at from assignments a left join assignment_done d on d.assignment_id = a.id and d.user_id = ${uid}
         where a.institute_id = ${m.institute_id} and a.closed_at is null and (a.batch_id = ${m.batch_id} or ${m.id} = any(a.member_ids)) order by d.done_at is not null, a.due_on limit 40`),
      uid ? db.many<Parameters<typeof pastView>[0]>(sql`select ${PAST} from cet_attempts where user_id = ${uid} and institute_id = ${m.institute_id} and finished_at is not null and kind <> 'practice' order by finished_at desc limit 60`) : [],
      uid ? loadMind(db, uid) : null,
      uid ? loadIdeas(db, uid) : [],
    ]);
    const course = m.course ?? batch?.course ?? null;
    const read = new Set(lessons.map((l) => l.topic_id));
    return {
      student: {
        id: m.id, name: m.name, email: m.email, phone: m.phone, rollNo: m.roll_no, status: m.status, erased: m.erased_at !== null, batchId: m.batch_id, batchName: batch?.name ?? null,
        course: m.course, effectiveCourse: course ? courseById(course)?.label ?? null : null, joinedAt: m.joined_at, addedAt: m.created_at,
        consent: consentOf(m), consentAt: consentOf(m) === 'needed' ? null : m.consent_at, guardianName: m.guardian_name, guardianContact: m.guardian_contact, notes: m.notes,
        week: courseWeek(batch?.starts_on, Date.now() + 5.5 * 3_600_000),
        request: requestView(m),
      },
      stats: {
        sessions: stats?.sessions_done ?? 0, practice: stats?.practice_done ?? 0, average: stats?.average_percent ?? null, last: stats?.last_percent ?? null,
        lastActiveAt: stats?.last_active_at ?? null, benchmarks: stats?.benchmarks ?? [], safetyFlags: stats?.safety_flags ?? 0,
        ready: readyOf(stats), written: { done: stats?.written_done ?? 0, last: stats?.written_last ?? null, best: stats?.written_best ?? null },
      },
      topics: courseTopics(course ?? undefined).map((t) => {
        const x = mastery.get(t.id);
        return { id: t.id, name: t.name, round: t.round, safety: t.safety, standing: standing(x), attempts: x?.attempts ?? 0, lastMark: x?.lastMark ?? null, read: read.has(t.id) };
      }),
      mind: mind && { ...mindView(mind)!, brief: mind.brief },
      ideas: ideas.filter((i) => !i.dismissed).map(ideaView),
      tests: tests.map(pastView),
      interviews: interviews.map((i) => ({
        id: i.id, kind: i.kind, company: i.company, date: i.counted_at, percent: i.percent, answered: i.answered, unsafe: i.unsafe, benchmark: i.benchmark === true, comments: i.comments,
        report: reportStatus(i), fairPlay: i.fair_play,
      })),
      devices: devices.map((d) => ({ id: d.id, label: d.label, status: d.status, lastSeenAt: d.last_seen_at, createdAt: d.created_at })),
      signedIn: sessions.map((x) => ({ what: describeAgent(x.user_agent), lastSeenAt: x.last_seen_at })),
      assignments: assignments.map((a) => ({ id: a.id, title: a.title, dueOn: a.due_on, doneAt: a.done_at })),
      timeline: timeline.map((e) => ({ action: e.action, by: e.actor_name, detail: e.detail, at: e.created_at })),
    };
  });

  app.patch('/teach/students/:id', {
    config: write,
    schema: {
      params: IdParams,
      querystring: InstituteQuery,
      body: Type.Object({
        name: Maybe(Text(200)), email: Maybe(Text(254)), phone: Maybe(Text(40)), rollNo: Maybe(Text(60)),
        batchId: Maybe(Type.Union([Uuid, Type.Null()])), course: Maybe(Type.Union([Text(40), Type.Null()])),
        guardianName: Maybe(Text(200)), guardianContact: Maybe(Text(200)), notes: Maybe(Text(4000)),
      }),
    },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    if (b.batchId) await batchIn(db, scope, b.batchId);
    if (b.batchId === null && scope.batches) throw invalid('Choose one of your batches.', 'batchId');
    // Two people may be editing the same student: what is not sent stays as it is then, not as it was.
    await db.tx(async (t) => {
      const m = await studentIn(t, scope, req.params.id, true);
      stillHere(m);
      const name = b.name === undefined ? m.name : line(b.name, 120);
      if (name.length < 2) throw invalid('Enter a name.', 'name');
      const email = b.email === undefined ? m.email : b.email.trim() ? cleanEmail(b.email) : null;
      if (b.email?.trim() && !email) throw invalid('That email address does not look right.', 'email');
      const phone = b.phone === undefined ? m.phone : b.phone.trim() ? cleanPhone(b.phone) : null;
      if (b.phone?.trim() && !phone) throw invalid('Enter a ten digit mobile number.', 'phone');
      const course = b.course === undefined ? m.course : b.course ? courseById(b.course)?.id : null;
      if (course === undefined) throw invalid('Choose a course from the list.', 'course');
      const rollNo = b.rollNo === undefined ? m.roll_no : line(b.rollNo, 40);
      if (rollNo && rollNo.toLowerCase() !== m.roll_no.toLowerCase()) {
        const used = await t.one(sql`select 1 as ok from members where institute_id = ${m.institute_id} and lower(roll_no) = ${rollNo.toLowerCase()} and status <> 'left' and id <> ${m.id}`);
        if (used) throw invalid('That roll number is already in use.', 'rollNo');
      }
      await setContact(t, m, email, phone);
      await t.run(sql`update members set name = ${name}, roll_no = ${rollNo}, batch_id = ${b.batchId === undefined ? m.batch_id : b.batchId}, course = ${course},
        guardian_name = ${b.guardianName === undefined ? m.guardian_name : line(b.guardianName, 120) || null},
        guardian_contact = ${b.guardianContact === undefined ? m.guardian_contact : line(b.guardianContact, 120) || null},
        notes = ${b.notes === undefined ? m.notes : block(b.notes, 4000)}, updated_at = now() where id = ${m.id}`);
      if (m.user_id && m.status !== 'requested' && name !== m.name) await t.run(sql`update users set name = ${name}, updated_at = now() where id = ${m.user_id}`);
      // Which fields, not what they said: the log outlives the details.
      const changed = EDITABLE.filter((k) => b[k] !== undefined);
      if (changed.length) await audit(t, req, { action: 'member.edited', instituteId: m.institute_id, memberId: m.id, detail: { fields: changed } });
    });
    return { saved: true };
  });

  const Action = Type.Union(
    (['approve', 'reject', 'pause', 'resume', 'leave', 'restore', 'confirm-guardian', 'reset-consent', 'invite', 'reset-password', 'sign-out'] as const).map((a) => Type.Literal(a)),
  );

  /** One change of state. Links are returned once and never stored readable. */
  app.post('/teach/students/:id/:action', { config: write, schema: { params: Type.Object({ id: Uuid, action: Action }), querystring: InstituteQuery } }, async (req): Promise<V.ActionResult> => {
    return act(req, await scopeOf(db, req), req.params.id, req.params.action as ActionName);
  });

  /** On a parent's or student's request, once they have left. There is no way back. */
  app.delete('/teach/students/:id', { config: { gate: 'owner', limit: 'staffWrite' }, schema: { params: IdParams, querystring: InstituteQuery } }, async (req): Promise<{ deleted: true }> => {
    const scope = await scopeOf(db, req);
    await db.tx(async (t) => {
      const m = await studentIn(t, scope, req.params.id, true);
      await eraseMember(t, m);
      await audit(t, req, { action: 'member.erased', instituteId: m.institute_id, memberId: m.id });
    });
    return { deleted: true };
  });

  type ActionName = 'approve' | 'reject' | 'pause' | 'resume' | 'leave' | 'restore' | 'confirm-guardian' | 'reset-consent' | 'invite' | 'reset-password' | 'sign-out';
  async function act(req: Parameters<typeof audit>[1], scope: Scope, id: string, action: ActionName): Promise<{ saved: true; joinCode?: string; resetToken?: string; hours?: number }> {
    return db.tx(async (t) => {
      // Locked first: of two teachers who decide at the same moment, the second is told what the first one did.
      const m = await studentIn(t, scope, id, true);
      if (action !== 'restore') stillHere(m);
      const note = (a: string) => audit(t, req, { action: a, instituteId: m.institute_id, memberId: m.id });
      switch (action) {
        case 'approve':
          await approve(t, m);
          break;
        case 'reject':
          await reject(t, m);
          break;
        case 'pause':
          await setStatus(t, m, 'paused');
          break;
        case 'resume':
          if (m.status !== 'paused') throw conflict('That student is not paused.');
          await setStatus(t, m, 'active');
          break;
        case 'leave':
          await setStatus(t, m, 'left');
          break;
        case 'restore':
          if (m.status !== 'left') throw conflict('That student has not left.');
          await setStatus(t, m, 'active');
          break;
        case 'confirm-guardian':
          if (consentOf(m) !== 'guardian_pending') throw conflict('That student is not waiting for a guardian’s permission.');
          await t.run(sql`update members set consent_status = 'guardian_confirmed', consent_by = ${who(req).user.id}, consent_at = now(), updated_at = now() where id = ${m.id}`);
          break;
        case 'reset-consent':
          await t.run(sql`update members set consent_status = 'needed', updated_at = now() where id = ${m.id}`);
          break;
        case 'invite': {
          if (m.status !== 'invited') throw conflict('That student has already joined. Send a password reset link instead.');
          const joinCode = await makeInvite(t, m.id, who(req).user.id);
          await note('member.invite');
          return { saved: true as const, joinCode };
        }
        case 'reset-password': {
          if (!m.user_id) throw conflict('That student has not joined yet. Send a join link instead.');
          await ownsSignIn(t, m);
          const resetToken = await issueLink(t, m.user_id, 'reset', RESET_HOURS * 60, who(req).user.id);
          await note('member.reset-link');
          return { saved: true as const, resetToken, hours: RESET_HOURS };
        }
        case 'sign-out':
          if (m.user_id) await t.run(sql`delete from auth_sessions where user_id = ${m.user_id}`);
          break;
      }
      await note(`member.${action}`);
      return { saved: true as const };
    });
  }

  /** The same change for many students. Each succeeds or fails alone, and the answer says which. */
  app.post('/teach/students/bulk', {
    config: bulk,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({
        ids: Type.Array(Uuid, { minItems: 1, maxItems: 500, uniqueItems: true }),
        action: Type.Union([Action, Type.Literal('set-batch')]),
        batchId: Maybe(Type.Union([Uuid, Type.Null()])),
      }),
    },
  }, async (req): Promise<V.BulkResult> => {
    const scope = await scopeOf(db, req);
    const { ids, action, batchId } = req.body;
    if (action === 'set-batch') {
      if (batchId === undefined || (batchId === null && scope.batches)) throw invalid('Choose a batch.', 'batchId');
      if (batchId) await batchIn(db, scope, batchId);
    }
    const people = await db.many<Member>(sql`select m.* from members m where ${and([sql`m.id = any(${ids}::uuid[])`, sql`m.role = 'student'`, inScope(scope)])}`);
    const done: Array<{ id: string; name: string; phone: string | null; email: string | null; joinCode?: string; resetToken?: string }> = [];
    const failed: Array<{ id: string; name: string; reason: string }> = [];
    for (const m of people) {
      try {
        if (action === 'set-batch') {
          await db.tx(async (t) => {
            stillHere(await studentIn(t, scope, m.id, true));
            await t.run(sql`update members set batch_id = ${batchId ?? null}, updated_at = now() where id = ${m.id}`);
            await audit(t, req, { action: 'member.set-batch', instituteId: m.institute_id, memberId: m.id, detail: { batchId } });
          });
          done.push({ id: m.id, name: m.name, phone: m.phone, email: m.email });
        } else {
          const { joinCode, resetToken } = await act(req, scope, m.id, action as ActionName);
          done.push({ id: m.id, name: m.name, phone: m.phone, email: m.email, joinCode, resetToken });
        }
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        failed.push({ id: m.id, name: m.name, reason: err.message });
      }
    }
    return { done, failed };
  });

  /** Asked for every few seconds by every open staff page, so it is one small query. */
  app.get('/teach/devices', { config: { gate: 'staff', limit: 'staffRead' }, schema: { querystring: InstituteQuery } }, async (req): Promise<{ waiting: V.WaitingDevice[] }> => {
    const scope = await scopeOf(db, req);
    return {
      waiting: await db.many<V.WaitingDevice>(sql`select d.id, m.id as "studentId", m.name, b.name as batch, d.label, d.created_at as at from devices d
        join members m on m.user_id = d.user_id and m.role = 'student' and m.status = 'active' left join batches b on b.id = m.batch_id
        where d.status = 'pending' and ${inScope(scope)} order by d.last_seen_at desc nulls last, d.created_at desc limit 20`),
    };
  });

  app.post('/teach/students/:id/devices/:deviceId/:action', {
    config: write,
    schema: { params: Type.Object({ id: Uuid, deviceId: Uuid, action: Type.Union([Type.Literal('approve'), Type.Literal('remove')]) }), querystring: InstituteQuery },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const m = await studentIn(db, scope, req.params.id);
    stillHere(m);
    if (!m.user_id) throw notFound('That device');
    await db.tx(async (t) => {
      await t.one(sql`select id from users where id = ${m.user_id} for update`);
      const all = await t.many<{ id: string; status: string; label: string }>(sql`select id, status, label from devices where user_id = ${m.user_id} order by created_at`);
      const d = all.find((x) => x.id === req.params.deviceId);
      if (!d) throw notFound('That device');
      if (req.params.action === 'approve') {
        const max = (await t.one<{ max_devices: number }>(sql`select max_devices from institutes where id = ${m.institute_id}`))!.max_devices;
        // A new phone replaces the oldest one, so the limit always holds.
        const active = all.filter((x) => x.status === 'active' && x.id !== d.id);
        const retire = active.slice(0, Math.max(0, active.length - max + 1)).map((x) => x.id);
        if (retire.length) await t.run(sql`update devices set status = 'revoked', updated_at = now() where id = any(${retire}::uuid[])`);
      }
      await t.run(sql`update devices set status = ${req.params.action === 'approve' ? 'active' : 'revoked'}, approved_by = ${who(req).user.id}, updated_at = now() where id = ${d.id}`);
      await audit(t, req, { action: `device.${req.params.action}`, instituteId: m.institute_id, memberId: m.id, detail: { label: d.label } });
    });
    return { saved: true };
  });
}
