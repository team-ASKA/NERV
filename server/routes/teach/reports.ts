/** A student's report as their teacher sees it: transcript, mark corrections, comments. */

import { Type } from 'typebox';
import { audit, inScope, scopeOf, who, type Scope } from '../../access.js';
import { sql, type Db } from '../../db/index.js';
import { conflict, invalid, notFound } from '../../errors.js';
import { enqueue } from '../../jobs/queue.js';
import { interviewTurns } from '../../learning/interviews.js';
import { recalculate, readReport, reportJob, reportStatus } from '../../learning/reports.js';
import type { MarkRow } from '../../learning/record.js';
import { readSound } from '../../learning/sound.js';
import { block } from '../../lib/contact.js';
import type { App, Services } from '../../services.js';
import { SoundParams } from '../interviews.js';
import { IdParams, InstituteQuery, Maybe, Text } from '../schemas.js';
import type * as V from '../../../shared/views.js';

interface Owner {
  member_id: string;
  user_id: string;
  name: string;
  /** Of the interview. */
  status: string;
}

/** The student whose interview this is, if this teacher may see them. A student who has left takes their record along. */
async function studentOf(db: Db, scope: Scope, interviewId: string): Promise<Owner> {
  const r = await db.one<Owner>(sql`
    select m.id as member_id, m.user_id, m.name, i.status from interviews i join members m on m.user_id = i.user_id and m.institute_id = i.institute_id
     where i.id = ${interviewId} and m.role = 'student' and m.status <> 'left' and ${inScope(scope)}`);
  if (!r) throw notFound('That report');
  return r;
}

export function teachReportRoutes(app: App, s: Services): void {
  const { db, jobs } = s;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;

  app.get('/teach/reports/:id', { config: { gate: 'staff', limit: 'staffRead' }, schema: { params: IdParams, querystring: InstituteQuery } }, async (req): Promise<V.TeachReport> => {
    const scope = await scopeOf(db, req);
    const student = await studentOf(db, scope, req.params.id);
    const [report, turns, job] = await Promise.all([
      readReport(db, req.params.id),
      interviewTurns(db, req.params.id),
      reportJob(db, req.params.id),
    ]);
    return {
      student: { id: student.member_id, name: student.name },
      report,
      status: reportStatus({ status: student.status, written: report !== null, job }),
      transcript: turns.map((t) => ({ round: t.round, role: t.role, text: t.text })),
    };
  });

  app.get('/teach/reports/:id/sound/:answer', {
    config: { gate: 'staff', limit: 'speech' }, schema: { params: SoundParams, querystring: InstituteQuery },
  }, async (req, reply) => {
    const scope = await scopeOf(db, req);
    const student = await studentOf(db, scope, req.params.id);
    const audio = await readSound(db, req.params.id, req.params.answer);
    if (!audio) throw notFound('That recording');
    // The student can see in the log who listened.
    await audit(db, req, { action: 'report.listened', instituteId: scope.instituteId, memberId: student.member_id, detail: { interview: req.params.id } });
    return reply.header('cache-control', 'private, no-store').type('application/octet-stream').send(Buffer.from(audio));
  });

  app.post('/teach/reports/:id/retry', { config: write, schema: { params: IdParams, querystring: InstituteQuery } }, async (req) => {
    const scope = await scopeOf(db, req);
    await studentOf(db, scope, req.params.id);
    if (await db.one(sql`select 1 as ok from reports where interview_id = ${req.params.id}`)) throw conflict('That report is already done.');
    await enqueue(db, 'report', req.params.id, {}, { again: true });
    jobs.kick();
    return { queued: true };
  });

  /** "I have looked at it." The notices stay in the report, and the student leaves the list of who needs something. */
  app.post('/teach/reports/:id/fair-play', { config: write, schema: { params: IdParams, querystring: InstituteQuery } }, async (req) => {
    const scope = await scopeOf(db, req);
    const student = await studentOf(db, scope, req.params.id);
    const changed = await db.one(sql`update interviews set fair_play = 'seen' where id = ${req.params.id} and fair_play = 'look' returning id`);
    if (changed) await audit(db, req, { action: 'report.fair_play', instituteId: scope.instituteId, memberId: student.member_id });
    return { saved: true };
  });

  /** A teacher's mark replaces the AI's everywhere. `restore` puts the AI's back. */
  app.patch('/teach/marks/:id', {
    config: write,
    schema: {
      params: IdParams, querystring: InstituteQuery,
      body: Type.Union([
        Type.Object({ restore: Type.Literal(true) }),
        Type.Object({ mark: Type.Integer({ minimum: 0, maximum: 4 }), reason: Text(600), unsafe: Maybe(Type.Boolean()) }),
      ]),
    },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const m = await db.one<MarkRow & { member_id: string }>(sql`
      select a.*, m.id as member_id from answer_marks a join members m on m.user_id = a.user_id and m.institute_id = a.institute_id
       where a.id = ${req.params.id} and m.role = 'student' and m.status <> 'left' and ${inScope(scope)}`);
    if (!m) throw notFound('That answer');
    const b = req.body;
    if ('restore' in b) {
      if (!m.corrected_by) throw conflict('That mark has not been changed.');
      await db.run(sql`update answer_marks set mark = ai_mark, reason = ai_reason, unsafe = ai_unsafe, corrected_by = null, corrected_at = null, updated_at = now() where id = ${m.id}`);
      await audit(db, req, { action: 'mark.restored', instituteId: scope.instituteId, memberId: m.member_id, detail: { answer: m.id } });
    } else {
      const reason = block(b.reason, 600);
      if (reason.length < 4) throw invalid('Say in a few words why. The student sees this.', 'reason');
      await db.tx(async (t) => {
        await t.run(sql`update answer_marks set mark = ${b.mark}, reason = ${reason}, unsafe = ${b.unsafe ?? (b.mark >= 3 ? false : m.unsafe)}, corrected_by = ${who(req).user.id}, corrected_at = now(), updated_at = now() where id = ${m.id}`);
        await audit(t, req, { action: 'mark.corrected', instituteId: scope.instituteId, memberId: m.member_id, detail: { answer: m.id, from: m.mark, to: b.mark } });
      });
    }
    await recalculate(db, m);
    return { saved: true };
  });

  app.post('/teach/reports/:id/comments', { config: write, schema: { params: IdParams, querystring: InstituteQuery, body: Type.Object({ body: Text(2_000, 1) }) } }, async (req, reply) => {
    const scope = await scopeOf(db, req);
    const student = await studentOf(db, scope, req.params.id);
    const text = block(req.body.body, 2_000);
    if (!text) throw invalid('Write something first.', 'body');
    const c = who(req);
    const row = await db.one<{ id: string }>(sql`insert into report_comments (interview_id, author_id, author_name, body) values (${req.params.id}, ${c.user.id}, ${c.member?.name || c.user.name || 'Teacher'}, ${text}) returning id`);
    await audit(db, req, { action: 'report.comment', instituteId: scope.instituteId, memberId: student.member_id });
    reply.status(201);
    return { id: row!.id };
  });

  /** One's own comment, or any when managing the institute. */
  app.delete('/teach/comments/:id', { config: write, schema: { params: IdParams, querystring: InstituteQuery } }, async (req) => {
    const scope = await scopeOf(db, req);
    const row = await db.one<{ interview_id: string; author_id: string | null }>(sql`select interview_id, author_id from report_comments where id = ${req.params.id}`);
    if (!row) throw notFound('That comment');
    await studentOf(db, scope, row.interview_id);
    if (row.author_id !== who(req).user.id && !scope.manage) throw notFound('That comment');
    await db.run(sql`delete from report_comments where id = ${req.params.id}`);
    return { deleted: true };
  });
}
