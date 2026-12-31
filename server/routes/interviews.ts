/** Interviews and their reports. The conversation itself runs over /voice. */

import { Type } from 'typebox';
import { who } from '../access.js';
import { sql } from '../db/index.js';
import { ApiError, conflict, notFound } from '../errors.js';
import { prepareClips } from '../jobs/index.js';
import { enqueue } from '../jobs/queue.js';
import { loadForm, saveForm } from '../learning/form.js';
import { closeInterview, doneRounds, interviewTurns, ownInterview, publicPlan, startInterview, startRetake, type InterviewRow } from '../learning/interviews.js';
import { readReport, reportJob, reportStatus, type JobStatus } from '../learning/reports.js';
import { forgetSounds, readSound } from '../learning/sound.js';
import { SPENT } from '../lib/usage.js';
import type { App, Services } from '../services.js';
import { planRounds, roundTitle, type SessionKind } from '../../shared/learning.js';
import { INTRO_PROMPT, remarkOf } from '../../shared/plannedTurn.js';
import { FORM_FIELDS } from '../../shared/form.js';
import { ROUND_COPY } from '../../shared/rounds.js';
import { IdParams, Maybe, Text, Uuid } from './schemas.js';
import type * as V from '../../shared/views.js';

export const SoundParams = Type.Object({ id: Uuid, answer: Uuid });

export function interviewRoutes(app: App, s: Services): void {
  const { db, content, jobs } = s;

  const view = async (i: InterviewRow) => ({
    id: i.id, status: i.status, startedAt: i.created_at, currentRound: i.current_round,
    plan: publicPlan(i.plan, await doneRounds(db, i.id)),
    titles: Object.fromEntries(planRounds(i.plan).map((r) => [r, roundTitle(i.plan, r, ROUND_COPY[r].title)])),
    watch: i.watch, moods: i.moods, keepSound: i.keep_sound, retakeOf: i.retake_of,
  });

  app.post('/interviews', {
    config: { gate: 'learner', limit: 'interviewStart' },
    schema: {
      body: Type.Object({
        kind: Maybe(Type.Union([Type.Literal('drill'), Type.Literal('round'), Type.Literal('mock'), Type.Literal('panel')])),
        company: Maybe(Text(40)), retakeOf: Maybe(Uuid),
        focusTopic: Maybe(Text(80)), assignmentId: Maybe(Uuid), replace: Maybe(Type.Boolean()),
      }),
    },
  }, async (req, reply): Promise<{ created: boolean; interview: V.InterviewView }> => {
    const { retakeOf, ...wanted } = req.body;
    if (s.usage.over()) throw new ApiError('quota', SPENT, { retryable: false });
    const r = retakeOf ? await startRetake(db, who(req), retakeOf, wanted.replace) : await startInterview(db, content, who(req), wanted);
    if (r.created) {
      await prepareClips(db, r.interview.id);
      jobs.kick();
      reply.status(201);
    }
    return { created: r.created, interview: await view(r.interview) };
  });

  /** What to show when an interview is opened again part way through. */
  app.get('/interviews/:id', { config: { gate: 'learner' }, schema: { params: IdParams } }, async (req): Promise<V.OpenInterview> => {
    const i = await ownInterview(db, req.params.id, who(req).user.id);
    if (!i.plan) throw notFound('That interview');
    const turns = await interviewTurns(db, i.id);
    return { interview: await view(i as InterviewRow), turns: turns.map((t) => ({ id: t.turnId, round: t.round, role: t.role, text: t.text, ...(t.role === 'interviewer' ? { remark: remarkOf(t.text, t.slot === null ? INTRO_PROMPT : t.kind === 'main' || t.purpose === 'return' ? i.plan.rounds[t.round]?.slots[t.slot]?.question : null) } : {}) })) };
  });

  /** Ends it now. Whatever was answered is marked. */
  app.post('/interviews/:id/finish', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req) => {
    const i = await ownInterview(db, req.params.id, who(req).user.id);
    const outcome = await closeInterview(db, i);
    if (outcome === 'reported') jobs.kick();
    return { outcome };
  });

  app.get('/interviews', {
    config: { gate: 'account' },
    schema: { querystring: Type.Object({ before: Maybe(Text(40)), limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50, default: 20 })) }) },
  }, async (req): Promise<V.InterviewList> => {
    const limit = req.query.limit ?? 20;
    const before = req.query.before && !Number.isNaN(Date.parse(req.query.before)) ? new Date(req.query.before).toISOString() : null;
    const rows = await db.many<{ id: string; kind: SessionKind | null; company: string | null; status: string; counted_at: string; written: boolean; percent: number | null; minutes: number | null; job: JobStatus | null; week: number | null; benchmark: boolean | null; answered: number; comments: number }>(sql`
      select i.id, i.kind, i.plan->>'company' as company, i.status, i.counted_at, r.interview_id is not null as written, r.percent, r.minutes, j.status as job, (i.plan->>'week')::int as week, (i.plan->>'benchmark')::boolean as benchmark,
             (select count(*)::int from answer_marks a where a.interview_id = i.id) as answered,
             (select count(*)::int from report_comments c where c.interview_id = i.id) as comments
        from interviews i left join reports r on r.interview_id = i.id left join jobs j on j.kind = 'report' and j.key = i.id::text
       where i.user_id = ${who(req).user.id} and i.retake_of is null and i.counted_at is not null ${before ? sql`and i.counted_at < ${before}::timestamptz` : sql``}
       order by i.counted_at desc limit ${limit + 1}`);
    const items = rows.slice(0, limit);
    return {
      items: items.map((r) => ({
        id: r.id, kind: r.kind, company: r.company, date: r.counted_at, percent: r.percent, minutes: r.minutes, week: r.week, benchmark: r.benchmark === true, answered: r.answered, comments: r.comments,
        report: reportStatus(r),
      })),
      next: rows.length > limit ? items[items.length - 1]!.counted_at : null,
    };
  });

  // --- the form ----------------------------------------------------------------

  app.get('/form', { config: { gate: 'account' } }, async (req): Promise<V.FormView> => loadForm(db, who(req).user.id));

  /** What the panel has in front of it. For interviews that begin from now on. */
  app.put('/form', {
    config: { gate: 'learner' },
    schema: { body: Type.Object(Object.fromEntries(FORM_FIELDS.map((f) => [f.id, Maybe(Text(f.max * 2))]))) },
  }, async (req): Promise<V.FormView> => ({ form: await saveForm(db, who(req).user.id, req.body), updatedAt: new Date().toISOString() }));

  // --- reports ---------------------------------------------------------------

  app.get('/reports/:id', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req): Promise<V.ReportReply> => {
    const c = who(req);
    const i = await ownInterview(db, req.params.id, c.user.id);
    const report = await readReport(db, i.id);
    if (report) {
      if (report.comments.some((x) => x.authorId !== c.user.id)) await db.run(sql`update report_comments set read_at = now() where interview_id = ${i.id} and read_at is null and author_id is distinct from ${c.user.id}::uuid`);
      return { status: 'ready' as const, report };
    }
    if (i.status !== 'active' && !i.counted_at) return { status: 'empty' as const, report: null };
    return { status: reportStatus({ status: i.status, written: false, job: await reportJob(db, i.id) }), report: null };
  });

  /** One answer as it was spoken, where the institute keeps the sound. */
  app.get('/reports/:id/sound/:answer', { config: { gate: 'account', limit: 'speech' }, schema: { params: SoundParams } }, async (req, reply) => {
    const i = await ownInterview(db, req.params.id, who(req).user.id);
    const audio = await readSound(db, i.id, req.params.answer);
    if (!audio) throw notFound('That recording');
    return reply.header('cache-control', 'private, no-store').type('application/octet-stream').send(Buffer.from(audio));
  });

  /** Their voice is theirs: they can remove it from a report at any time. The words and marks stay. */
  app.delete('/reports/:id/sound', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req) => {
    const i = await ownInterview(db, req.params.id, who(req).user.id);
    return { deleted: await forgetSounds(db, i.id) };
  });

  app.post('/reports/:id/retry', { config: { gate: 'account', limit: 'heavyModel' }, schema: { params: IdParams } }, async (req) => {
    const i = await ownInterview(db, req.params.id, who(req).user.id);
    if (i.status === 'active' || !i.counted_at) throw conflict('That interview has nothing to mark yet.');
    if (await db.one(sql`select 1 as ok from reports where interview_id = ${i.id}`)) throw conflict('That report is already done.');
    await enqueue(db, 'report', i.id, {}, { again: true });
    jobs.kick();
    return { queued: true };
  });
}
