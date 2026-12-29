/** Batches: dates and course, the class link, and how the class stands on each topic. */

import { Type } from 'typebox';
import { audit, batchIn, scopeOf, type Batch, type Scope } from '../../access.js';
import { json, sql, type Db } from '../../db/index.js';
import { conflict, forbidden, invalid } from '../../errors.js';
import { line } from '../../lib/contact.js';
import { indiaDate, isDate } from '../../lib/time.js';
import { newClassCode } from '../../people/roster.js';
import type { App, Services } from '../../services.js';
import { COURSE_WEEKS, courseTopics, courseWeek } from '../../../shared/learning.js';
import { courseById } from '../../../shared/syllabus.js';
import { DateText, IdParams, InstituteQuery, Maybe, Text } from '../schemas.js';
import { topicStandings } from './overview.js';
import type * as V from '../../../shared/views.js';

const WEEKS = 13;

const view = (b: Batch & { students?: number; waiting?: number }) => ({
  id: b.id, name: b.name, course: b.course, courseName: courseById(b.course ?? undefined)?.label ?? null, startsOn: b.starts_on, endsOn: b.ends_on,
  week: courseWeek(b.starts_on, Date.now() + 5.5 * 3_600_000), ended: b.ends_on < indiaDate(), archived: b.archived_at !== null,
  joinCode: b.join_open ? b.join_code : null, students: b.students ?? 0, waiting: b.waiting ?? 0,
});

/** Only people who see every batch may make or change one. */
const mayEdit = (s: Scope) => {
  if (s.batches) throw forbidden('Ask the institute owner to change batches.');
};

function dates(startsOn: string, endsOn: string | undefined): { startsOn: string; endsOn: string } {
  if (!isDate(startsOn)) throw invalid('Choose a start date.', 'startsOn');
  const end = endsOn ?? new Date(Date.parse(startsOn) + (WEEKS * 7 - 1) * 86_400_000).toISOString().slice(0, 10);
  if (!isDate(end) || end < startsOn) throw invalid('The end date must be after the start date.', 'endsOn');
  if (Date.parse(end) - Date.parse(startsOn) > 370 * 86_400_000) throw invalid('A batch can run for a year at most.', 'endsOn');
  return { startsOn, endsOn: end };
}

export function batchRoutes(app: App, s: Services): void {
  const { db } = s;
  const read = { gate: 'staff', limit: 'staffRead' } as const;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;

  app.get('/teach/batches', { config: read, schema: { querystring: InstituteQuery } }, async (req): Promise<V.BatchList> => {
    const scope = await scopeOf(db, req);
    const rows = await db.many<Batch & { students: number; waiting: number }>(sql`
      select b.*, (select count(*)::int from members m where m.batch_id = b.id and m.role = 'student' and m.status in ('invited','active','paused')) as students,
             (select count(*)::int from members m where m.batch_id = b.id and m.status = 'requested') as waiting
        from batches b where b.institute_id = ${scope.instituteId} ${scope.batches ? sql`and b.id = any(${scope.batches}::uuid[])` : sql``}
       order by b.archived_at is not null, b.starts_on desc, b.name`);
    return { batches: rows.map(view), canEdit: scope.batches === null };
  });

  const Fields = { name: Text(120, 1), course: Type.Union([Text(40), Type.Null()]), startsOn: DateText, endsOn: Maybe(DateText) };

  app.post('/teach/batches', { config: write, schema: { querystring: InstituteQuery, body: Type.Object(Fields) } }, async (req, reply): Promise<{ batch: V.BatchView }> => {
    const scope = await scopeOf(db, req);
    mayEdit(scope);
    const b = req.body;
    const name = line(b.name, 120);
    if (!name) throw invalid('Give the batch a name.', 'name');
    if (b.course && !courseById(b.course)) throw invalid('Choose a course from the list.', 'course');
    const d = dates(b.startsOn, b.endsOn);
    const row = await db.one<Batch>(sql`insert into batches (institute_id, name, course, starts_on, ends_on) values (${scope.instituteId}, ${name}, ${b.course}, ${d.startsOn}, ${d.endsOn}) returning *`);
    await audit(db, req, { action: 'batch.created', instituteId: scope.instituteId, detail: { name } });
    reply.status(201);
    return { batch: view(row!) };
  });

  app.patch('/teach/batches/:id', {
    config: write,
    schema: { params: IdParams, querystring: InstituteQuery, body: Type.Partial(Type.Object({ ...Fields, archived: Type.Boolean() })) },
  }, async (req): Promise<{ batch: V.BatchView }> => {
    const scope = await scopeOf(db, req);
    mayEdit(scope);
    const old = await batchIn(db, scope, req.params.id);
    const b = req.body;
    const name = b.name === undefined ? old.name : line(b.name, 120);
    if (!name) throw invalid('Give the batch a name.', 'name');
    if (b.course && !courseById(b.course)) throw invalid('Choose a course from the list.', 'course');
    const d = dates(b.startsOn ?? old.starts_on, b.endsOn ?? old.ends_on);
    const archived = b.archived ?? old.archived_at !== null;
    const row = await db.one<Batch>(sql`update batches set name = ${name}, course = ${b.course === undefined ? old.course : b.course}, starts_on = ${d.startsOn}, ends_on = ${d.endsOn},
      archived_at = ${archived ? (old.archived_at ?? new Date().toISOString()) : null}, join_open = ${archived ? false : old.join_open}, updated_at = now() where id = ${old.id} returning *`);
    await audit(db, req, { action: b.archived === undefined ? 'batch.edited' : archived ? 'batch.archived' : 'batch.restored', instituteId: scope.instituteId, detail: { name } });
    return { batch: view(row!) };
  });

  /** A batch made by mistake. One with people in it is archived instead. */
  app.delete('/teach/batches/:id', { config: write, schema: { params: IdParams, querystring: InstituteQuery } }, async (req) => {
    const scope = await scopeOf(db, req);
    mayEdit(scope);
    const b = await batchIn(db, scope, req.params.id);
    if (await db.one(sql`select 1 as ok from members where batch_id = ${b.id} limit 1`)) throw conflict('There are students in this batch. Move them, or archive the batch.');
    await db.run(sql`delete from batches where id = ${b.id}`);
    await audit(db, req, { action: 'batch.deleted', instituteId: scope.instituteId, detail: { name: b.name } });
    return { deleted: true };
  });

  /** The link a whole class can use. Everyone who does waits for approval. */
  app.post('/teach/batches/:id/link', {
    config: write,
    schema: { params: IdParams, querystring: InstituteQuery, body: Type.Object({ action: Type.Union([Type.Literal('open'), Type.Literal('close'), Type.Literal('replace')]) }) },
  }, async (req): Promise<{ batch: V.BatchView }> => {
    const scope = await scopeOf(db, req);
    const b = await batchIn(db, scope, req.params.id);
    const { action } = req.body;
    if (action !== 'close' && (b.archived_at || b.ends_on < indiaDate())) throw conflict('That batch has ended.');
    const code = action === 'replace' || !b.join_code ? newClassCode() : b.join_code;
    const row = await db.one<Batch>(sql`update batches set join_code = ${code}, join_open = ${action !== 'close'}, updated_at = now() where id = ${b.id} returning *`);
    await audit(db, req, { action: `batch.link-${action}`, instituteId: scope.instituteId, detail: { name: b.name } });
    return { batch: view(row!) };
  });

  /** Every student against every topic. */
  app.get('/teach/batches/:id', { config: read, schema: { params: IdParams, querystring: InstituteQuery } }, async (req): Promise<V.BatchDetail> => {
    const scope = await scopeOf(db, req);
    const b = await batchIn(db, scope, req.params.id);
    const [people, marks, topics, reads] = await Promise.all([
      db.many<{ id: string; user_id: string | null; name: string; status: V.MemberStatus; sessions: number | null; average: number | null; benchmarks: Array<{ at: string; percent: number }> | null }>(sql`
        select m.id, m.user_id, m.name, m.status, st.sessions_done as sessions, st.average_percent as average, st.benchmarks
          from members m left join learner_stats st on st.user_id = m.user_id
         where m.batch_id = ${b.id} and m.role = 'student' and m.status in ('invited','active','paused') order by lower(m.name)`),
      db.many<{ user_id: string; topic_id: string; score: number; attempts: number }>(sql`
        select t.user_id, t.topic_id, t.score, t.attempts from topic_mastery t join members m on m.user_id = t.user_id where m.batch_id = ${b.id} and t.attempts > 0`),
      topicStandings(db, scope, b.id),
      db.many<{ topic_id: string; n: number }>(sql`select r.topic_id, count(*)::int as n from lesson_reads r join members m on m.user_id = r.user_id where m.batch_id = ${b.id} and m.role = 'student' and m.status in ('active','paused') group by r.topic_id`),
    ]);
    const by = new Map<string, Record<string, [number, number]>>();
    for (const x of marks) {
      const row = by.get(x.user_id) ?? {};
      row[x.topic_id] = [Math.round(x.score * 100), x.attempts];
      by.set(x.user_id, row);
    }
    const read = new Map(reads.map((r) => [r.topic_id, r.n]));
    return {
      batch: view({ ...b, students: people.length }),
      weeks: COURSE_WEEKS.map((w) => ({ week: w.week, title: w.title, benchmark: w.benchmark, topics: w.topics })),
      topics: courseTopics(b.course ?? undefined).map((t) => {
        const x = topics.find((y) => y.id === t.id);
        return { id: t.id, name: t.name, round: t.round, safety: t.safety, percent: x?.percent ?? null, weak: x?.weak ?? 0, tried: x?.students ?? 0, read: read.get(t.id) ?? 0 };
      }),
      students: people.map((p) => ({ id: p.id, name: p.name, status: p.status, sessions: p.sessions ?? 0, average: p.average, benchmarks: p.benchmarks ?? [], marks: (p.user_id && by.get(p.user_id)) || {} })),
    };
  });
}

/** Which batches a limited teacher has. */
export async function setBatches(t: Db, memberId: string, instituteId: string, batchIds: string[] | null): Promise<void> {
  await t.run(sql`delete from batch_staff where member_id = ${memberId}`);
  await t.run(sql`update members set all_batches = ${batchIds === null}, updated_at = now() where id = ${memberId}`);
  if (batchIds?.length) {
    // Ids from another institute are simply not matched.
    await t.run(sql`insert into batch_staff (batch_id, member_id) select b.id, ${memberId}::uuid from batches b
      where b.institute_id = ${instituteId} and b.id in (select (jsonb_array_elements_text(${json(batchIds)}))::uuid)`);
  }
}
