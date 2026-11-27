import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { enforce } from '../../_lib/rateLimit.js';
import { fail, ok, methodNotAllowed } from '../../_lib/respond.js';
import { hasSupabase, admin } from '../../_lib/supabaseAdmin.js';

/**
 * GET /api/reports/:id — one owned report, addressed by either its session id
 * (durable interviews) or its interview row id (history / legacy rows). When
 * no report row exists yet it reports the job status for the session.
 * DELETE /api/reports/:id — owned deletion.
 * Ownership errors return 404 so IDs are not enumerable.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const user = await requireUser(req, res);
  if (!user) return;
  if (!hasSupabase()) return fail(res, 'unavailable', 'Application data is not configured.');
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (typeof id !== 'string' || !id) return fail(res, 'validation', 'Invalid report id.');

  const db = admin();
  if (req.method === 'GET') {
    if (!(await enforce(req, res, 'reportRead', user.uid))) return;
    const { data: bySession } = await db
      .from('interviews')
      .select('*')
      .eq('session_id', id)
      .eq('user_id', user.uid)
      .maybeSingle();
    if (bySession) return ok(res, { report: bySession, jobStatus: 'ready' });

    const { data: byId } = await db.from('interviews').select('*').eq('id', id).eq('user_id', user.uid).maybeSingle();
    if (byId) return ok(res, { report: byId, jobStatus: 'ready', legacy: !(byId as { session_id?: string }).session_id });

    // No report row yet: is the session ours, and is a job pending/failed?
    const { data: sess } = await db.from('interview_sessions').select('id,user_id,status').eq('id', id).maybeSingle();
    const s = sess as { user_id: string; status: string } | null;
    if (!s || s.user_id !== user.uid) return fail(res, 'not_found', 'That report was not found.');
    const { data: job } = await db
      .from('report_jobs')
      .select('status,error_code')
      .eq('session_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const j = job as { status: string; error_code: string | null } | null;
    if (!j) return ok(res, { report: null, jobStatus: 'transcript_only' });
    return ok(res, { report: null, jobStatus: j.status, errorCode: j.error_code });
  }
  if (req.method === 'DELETE') {
    if (!(await enforce(req, res, 'reportDelete', user.uid))) return;
    const { data } = await db.from('interviews').delete().eq('id', id).eq('user_id', user.uid).select('id');
    if (!data || (Array.isArray(data) && data.length === 0)) {
      return fail(res, 'not_found', 'That report was not found.');
    }
    return ok(res, { deleted: true });
  }
  return methodNotAllowed(res, ['GET', 'DELETE']);
}
