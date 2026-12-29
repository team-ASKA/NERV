/** Assignments and announcements. */

import { Type } from 'typebox';
import { audit, batchIn, inScope, scopeOf, who, type Scope } from '../../access.js';
import { and, sql, type Db } from '../../db/index.js';
import { forbidden, invalid, notFound } from '../../errors.js';
import { knownWhat, nameOf } from '../../learning/cet.js';
import { settleAssignments, type AssignmentRow } from '../../learning/assignments.js';
import { block, line } from '../../lib/contact.js';
import { indiaDate, isDate } from '../../lib/time.js';
import type { App, Services } from '../../services.js';
import { companyById } from '../../../shared/companies.js';
import { SUBJECT_TEST } from '../../../shared/cet/papers.js';
import { SESSION_KINDS, topicById } from '../../../shared/learning.js';
import { DateText, IdParams, InstituteQuery, Maybe, Text, Uuid } from '../schemas.js';
import type * as V from '../../../shared/views.js';

/** Assignments and announcements a limited teacher may see: their batches, or their students. */
const visible = (s: Scope) =>
  s.batches ? sql`(a.batch_id = any(${s.batches}::uuid[]) or exists (select 1 from members x where x.id = any(a.member_ids) and x.batch_id = any(${s.batches}::uuid[])))` : sql`true`;

/** A teacher with some batches sees work that reaches into them, but only changes what is theirs. */
function mayChange(s: Scope, a: AssignmentRow, userId: string): void {
  if (s.batches && a.created_by !== userId && !(a.batch_id && s.batches.includes(a.batch_id))) throw forbidden('Someone else set this for students in several batches. Ask them or the owner to change it.');
}

const people = (db: Db, a: AssignmentRow, s?: Scope) =>
  db.many<{ id: string; user_id: string | null; name: string; done_at: string | null; interview_id: string | null; attempt_id: string | null; percent: number | null }>(sql`
    select m.id, m.user_id, m.name, d.done_at, d.interview_id, d.attempt_id, t.percent from members m left join assignment_done d on d.assignment_id = ${a.id} and d.user_id = m.user_id
      left join cet_attempts t on t.id = d.attempt_id
     where m.institute_id = ${a.institute_id} and m.role = 'student' and m.status in ('active','paused','invited') and (m.batch_id = ${a.batch_id} or m.id = any(${a.member_ids}::uuid[])) ${s ? sql`and ${inScope(s)}` : sql``}
     order by d.done_at is not null, lower(m.name)`);

const view = (a: AssignmentRow & { batch_name?: string | null; people?: number; done?: number }) => ({
  id: a.id, title: a.title, note: a.note, type: a.type, kind: a.kind, company: a.company, amount: a.amount, paper: a.paper, topicId: a.topic_id, topic: a.topic_id ? topicById(a.topic_id)?.name ?? null : null,
  batchId: a.batch_id, batchName: a.batch_name ?? null, dueOn: a.due_on, overdue: a.due_on < indiaDate(), createdAt: a.created_at, closed: a.closed_at !== null, people: a.people ?? 0, done: a.done ?? 0,
});

export function workRoutes(app: App, s: Services): void {
  const { db } = s;
  const read = { gate: 'staff', limit: 'staffRead' } as const;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;

  app.get('/teach/assignments', { config: read, schema: { querystring: InstituteQuery } }, async (req): Promise<{ assignments: V.AssignmentLine[] }> => {
    const scope = await scopeOf(db, req);
    const rows = await db.many<AssignmentRow & { batch_name: string | null; people: number; done: number }>(sql`
      select a.*, b.name as batch_name,
             (select count(*)::int from members m where m.institute_id = a.institute_id and m.role = 'student' and m.status in ('active','paused','invited') and (m.batch_id = a.batch_id or m.id = any(a.member_ids))) as people,
             (select count(*)::int from assignment_done d join members m on m.user_id = d.user_id and m.status in ('active','paused') where d.assignment_id = a.id) as done
        from assignments a left join batches b on b.id = a.batch_id
       where a.institute_id = ${scope.instituteId} and ${visible(scope)} order by a.closed_at is not null, case when a.closed_at is null then a.due_on end, a.due_on desc, a.created_at desc limit 200`);
    return { assignments: rows.map(view) };
  });

  app.post('/teach/assignments', {
    config: write,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({
        title: Maybe(Text(160)), note: Maybe(Text(1_000)), type: Type.Union([Type.Literal('interview'), Type.Literal('practice'), Type.Literal('lesson'), Type.Literal('test')]),
        kind: Maybe(Type.Union([Type.Literal('drill'), Type.Literal('round'), Type.Literal('mock'), Type.Literal('panel')])), company: Maybe(Text(40)), amount: Maybe(Type.Integer({ minimum: 1, maximum: 50 })), paper: Maybe(Text(80)),
        topicId: Maybe(Type.Union([Text(80), Type.Null()])), dueOn: DateText, batchId: Maybe(Type.Union([Uuid, Type.Null()])), memberIds: Maybe(Type.Array(Uuid, { maxItems: 500, uniqueItems: true })),
      }),
    },
  }, async (req, reply): Promise<{ assignment: V.AssignmentLine }> => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    const topic = b.topicId && b.type !== 'test' ? topicById(b.topicId) : null;
    if (b.topicId && b.type !== 'test' && !topic) throw invalid('Choose a topic from the list.', 'topicId');
    if (b.type === 'lesson' && !topic) throw invalid('Choose which lesson to read.', 'topicId');
    if (!isDate(b.dueOn) || b.dueOn < indiaDate()) throw invalid('Choose a day from today on.', 'dueOn');
    const kind = b.type === 'interview' ? (topic ? 'drill' : b.kind ?? 'drill') : null;
    const company = kind === 'panel' && b.company ? companyById(b.company) : undefined;
    if (kind === 'panel' && b.company && !company) throw invalid('Choose a company from the list.', 'company');
    const paper = b.type === 'test' ? b.paper ?? '' : null;
    if (paper !== null && !knownWhat(paper)) throw invalid('Choose a test from the list.', 'paper');
    const amount = b.type === 'practice' ? b.amount ?? 5 : null;
    if (b.batchId) await batchIn(db, scope, b.batchId);
    let ids: string[] = [];
    if (!b.batchId) {
      if (!b.memberIds?.length) throw invalid('Choose a batch, or choose students.', 'batchId');
      // Only students this teacher can see; anyone else's id is dropped.
      ids = (await db.many<{ id: string }>(sql`select m.id from members m where ${and([sql`m.id = any(${b.memberIds}::uuid[])`, sql`m.role = 'student'`, sql`m.status <> 'left'`, inScope(scope)])}`)).map((m) => m.id);
      if (!ids.length) throw notFound('Those students');
    }
    const title = line(b.title, 160) || (paper !== null ? (paper.startsWith('subject:') ? `${nameOf(paper)}: ${SUBJECT_TEST.questions} questions` : nameOf(paper)) : b.type === 'interview' ? `${SESSION_KINDS[kind!].label}${company ? `: ${company.short}` : ''}${topic ? `: ${topic.name}` : ''}` : b.type === 'practice' ? `${amount} practice answers${topic ? `: ${topic.name}` : ''}` : `Read the lesson: ${topic!.name}`);
    const row = await db.one<AssignmentRow>(sql`
      insert into assignments (institute_id, batch_id, member_ids, title, note, type, kind, company, amount, paper, topic_id, due_on, created_by)
      values (${scope.instituteId}, ${b.batchId ?? null}, ${ids}::uuid[], ${title}, ${block(b.note, 1_000)}, ${b.type}, ${kind}, ${company?.id ?? null}, ${amount}, ${paper}, ${topic?.id ?? null}, ${b.dueOn}, ${who(req).user.id}) returning *`);
    await audit(db, req, { action: 'assignment.created', instituteId: scope.instituteId, detail: { title } });
    // A lesson already read counts at once.
    if (b.type === 'lesson') for (const p of await people(db, row!)) if (p.user_id) await settleAssignments(db, p.user_id);
    reply.status(201);
    return { assignment: view(row!) };
  });

  const find = async (scope: Scope, id: string): Promise<AssignmentRow & { batch_name: string | null }> => {
    const a = await db.one<AssignmentRow & { batch_name: string | null }>(sql`select a.*, b.name as batch_name from assignments a left join batches b on b.id = a.batch_id
      where a.id = ${id} and a.institute_id = ${scope.instituteId} and ${visible(scope)}`);
    if (!a) throw notFound('That assignment');
    return a;
  };

  app.get('/teach/assignments/:id', { config: read, schema: { params: IdParams, querystring: InstituteQuery } }, async (req): Promise<V.AssignmentDetail> => {
    const scope = await scopeOf(db, req);
    const a = await find(scope, req.params.id);
    const list = await people(db, a, scope);
    return {
      assignment: view({ ...a, people: list.length, done: list.filter((p) => p.done_at).length }),
      people: list.map((p) => ({ id: p.id, name: p.name, doneAt: p.done_at, interviewId: p.interview_id, attemptId: p.attempt_id, percent: p.percent })),
    };
  });

  app.patch('/teach/assignments/:id', {
    config: write, schema: { params: IdParams, querystring: InstituteQuery, body: Type.Object({ title: Maybe(Text(160, 1)), note: Maybe(Text(1_000)), dueOn: Maybe(DateText), closed: Maybe(Type.Boolean()) }) },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const a = await find(scope, req.params.id);
    mayChange(scope, a, who(req).user.id);
    const b = req.body;
    if (b.dueOn && !isDate(b.dueOn)) throw invalid('Choose a date.', 'dueOn');
    await db.run(sql`update assignments set title = ${b.title === undefined ? a.title : line(b.title, 160) || a.title}, note = ${b.note === undefined ? a.note : block(b.note, 1_000)}, due_on = ${b.dueOn ?? a.due_on},
      closed_at = ${(b.closed ?? a.closed_at !== null) ? (a.closed_at ?? new Date().toISOString()) : null} where id = ${a.id}`);
    return { saved: true };
  });

  app.delete('/teach/assignments/:id', { config: write, schema: { params: IdParams, querystring: InstituteQuery } }, async (req) => {
    const scope = await scopeOf(db, req);
    const a = await find(scope, req.params.id);
    mayChange(scope, a, who(req).user.id);
    await db.run(sql`delete from assignments where id = ${a.id}`);
    await audit(db, req, { action: 'assignment.deleted', instituteId: scope.instituteId, detail: { title: a.title } });
    return { deleted: true };
  });

  // --- announcements -----------------------------------------------------------

  app.get('/teach/announcements', { config: read, schema: { querystring: InstituteQuery } }, async (req): Promise<{ announcements: V.AnnouncementLine[] }> => {
    const scope = await scopeOf(db, req);
    const rows = await db.many<{ id: string; title: string; body: string; batch_id: string | null; batch_name: string | null; ends_on: string | null; author_name: string; created_at: string; reads: number }>(sql`
      select a.*, b.name as batch_name, (select count(*)::int from announcement_reads r where r.announcement_id = a.id) as reads
        from announcements a left join batches b on b.id = a.batch_id
       where a.institute_id = ${scope.instituteId} ${scope.batches ? sql`and (a.batch_id is null or a.batch_id = any(${scope.batches}::uuid[]))` : sql``} order by a.created_at desc limit 100`);
    return {
      announcements: rows.map((a) => ({
        id: a.id, title: a.title, body: a.body, batchId: a.batch_id, batchName: a.batch_name, endsOn: a.ends_on, ended: a.ends_on !== null && a.ends_on < indiaDate(), author: a.author_name, at: a.created_at, reads: a.reads,
      })),
    };
  });

  app.post('/teach/announcements', {
    config: write, schema: { querystring: InstituteQuery, body: Type.Object({ title: Text(160, 1), body: Text(4_000), batchId: Type.Union([Uuid, Type.Null()]), endsOn: Maybe(Type.Union([DateText, Type.Null()])) }) },
  }, async (req, reply) => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    if (b.batchId) await batchIn(db, scope, b.batchId);
    else if (scope.batches) throw invalid('Choose one of your batches.', 'batchId');
    const title = line(b.title, 160);
    if (!title) throw invalid('Write a title.', 'title');
    if (b.endsOn && (!isDate(b.endsOn) || b.endsOn < indiaDate())) throw invalid('Choose a day from today on.', 'endsOn');
    const c = who(req);
    const row = await db.one<{ id: string }>(sql`insert into announcements (institute_id, batch_id, title, body, ends_on, created_by, author_name)
      values (${scope.instituteId}, ${b.batchId}, ${title}, ${block(b.body, 4_000)}, ${b.endsOn ?? null}, ${c.user.id}, ${c.member?.name || c.user.name || 'Your institute'}) returning id`);
    await audit(db, req, { action: 'announcement.created', instituteId: scope.instituteId, detail: { title } });
    reply.status(201);
    return { id: row!.id };
  });

  app.delete('/teach/announcements/:id', { config: write, schema: { params: IdParams, querystring: InstituteQuery } }, async (req) => {
    const scope = await scopeOf(db, req);
    const n = await db.run(sql`delete from announcements where id = ${req.params.id} and institute_id = ${scope.instituteId}
      ${scope.batches ? sql`and batch_id = any(${scope.batches}::uuid[])` : sql``}`);
    if (!n) throw notFound('That announcement');
    await audit(db, req, { action: 'announcement.deleted', instituteId: scope.instituteId });
    return { deleted: true };
  });
}
