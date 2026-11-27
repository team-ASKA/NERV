import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../../_lib/auth.js';
import { enforce } from '../../../_lib/rateLimit.js';
import { fail, ok, methodNotAllowed } from '../../../_lib/respond.js';
import { hasSupabase, admin } from '../../../_lib/supabaseAdmin.js';
import { reportBullId, reportDbKey } from '../../../../shared/queueIds.js';
import { isUuid } from '../../../../shared/api.js';

/**
 * POST /api/sessions/:id/finalize — complete once, queue exactly one report.
 * Idempotent: repeated calls return the same report location/status.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const user = await requireUser(req, res);
  if (!user) return;
  if (!(await enforce(req, res, 'sessionFinalize', user.uid))) return;
  if (!hasSupabase()) return fail(res, 'unavailable', 'Application data is not configured.');

  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (typeof id !== 'string' || !isUuid(id)) return fail(res, 'validation', 'Invalid session id.');

  const db = admin();
  const { data: sess } = await db.from('interview_sessions').select('*').eq('id', id).single();
  const s = sess as { user_id: string; status: string } | null;
  if (!s || s.user_id !== user.uid) return fail(res, 'not_found', 'That session was not found.');

  const body = (req.body ?? {}) as {
    report?: {
      summaryMarkdown?: unknown;
      questionsData?: unknown;
      metrics?: unknown;
      totalDurationMinutes?: unknown;
    };
  };
  const report = body.report && typeof body.report === 'object' ? body.report : null;

  // The client already holds the whole interview (transcript, per-question
  // expression, scratchpad) and has had the written evaluation generated via
  // /api/summary. Persisting that as the report row makes the report durable
  // without a worker; the queued-job path below remains for deployments that
  // finalize without one.
  if (report) {
    const summary = typeof report.summaryMarkdown === 'string' ? report.summaryMarkdown.slice(0, 60_000) : '';
    const questionsData = report.questionsData && typeof report.questionsData === 'object' ? report.questionsData : null;
    const size = JSON.stringify(questionsData ?? {}).length;
    if (size > 900_000) return fail(res, 'payload_too_large', 'That report is too large to save.');
    const minutes = typeof report.totalDurationMinutes === 'number' ? Math.max(0, Math.round(report.totalDurationMinutes)) : null;
    const { data: snap } = await db.from('interview_sessions').select('resume_snapshot').eq('id', id).single();
    const { error: saveErr } = await db.from('interviews').upsert(
      {
        user_id: user.uid,
        session_id: id,
        report_status: 'ready',
        report_schema_version: 2,
        summary_markdown: summary,
        questions_data: questionsData,
        metrics: report.metrics && typeof report.metrics === 'object' ? report.metrics : {},
        total_duration_minutes: minutes,
        evaluation: { summary: summary.slice(0, 2000) },
        resume_snapshot: (snap as { resume_snapshot?: unknown } | null)?.resume_snapshot ?? null,
        provenance: { source: 'client-finalize', promptVersion: 'v2' },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'session_id' },
    );
    if (saveErr) return fail(res, 'upstream', 'Could not save the report.', { retryable: true });
    await db
      .from('interview_sessions')
      .update({ status: 'complete', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id);
    return ok(res, { reportUrl: `/reports/${id}`, status: 'ready' });
  }

  if (s.status === 'complete') {
    return ok(res, { reportUrl: `/reports/${id}`, status: 'pending' });
  }

  const { error: upErr } = await db
    .from('interview_sessions')
    .update({ status: 'complete', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'active')
    .select('id');
  if (upErr) return fail(res, 'upstream', 'Could not finalize that session.', { retryable: true });

  // One report job per session+version; outbox event drives the worker.
  const dbKey = reportDbKey(id, 1);
  const bullId = reportBullId(id, 1);
  await db.from('report_jobs').upsert(
    { session_id: id, user_id: user.uid, report_version: 1, status: 'queued' },
    { onConflict: 'session_id,report_version' },
  );
  await db.from('job_outbox').upsert(
    { kind: 'report', aggregate_id: id, business_key: dbKey, run_id: bullId, payload: { sessionId: id } },
    { onConflict: 'business_key' },
  );

  return ok(res, { reportUrl: `/reports/${id}`, status: 'pending' });
}
