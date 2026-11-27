import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../_lib/auth.js';
import { enforce } from '../_lib/rateLimit.js';
import { fail, ok, methodNotAllowed } from '../_lib/respond.js';
import { hasSupabase } from '../_lib/supabaseAdmin.js';
import { createSession } from '../_lib/sessions.js';
import { isUuid } from '../../shared/api.js';
import type { InterviewSession } from '../../shared/session.js';
import { coerceCandidate, type CandidateProfile } from '../../shared/interview.js';

/** POST /api/sessions — create an owned session pinned to a resume snapshot. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const user = await requireUser(req, res);
  if (!user) return;
  if (!(await enforce(req, res, 'sessionCreate', user.uid))) return;
  if (!hasSupabase()) return fail(res, 'unavailable', 'Application data is not configured.');

  const body = (req.body ?? {}) as {
    requestId?: unknown;
    resumeId?: unknown;
    genericMode?: unknown;
    durationMinutes?: unknown;
    inputMode?: unknown;
  };
  if (typeof body.requestId !== 'string' || !body.requestId) return fail(res, 'validation', 'requestId is required.');
  const durationMinutes = body.durationMinutes === 5 || body.durationMinutes === 15 ? body.durationMinutes : 10;
  const inputMode: InterviewSession['inputMode'] =
    body.inputMode === 'voice' || body.inputMode === 'text' ? body.inputMode : 'both';
  const genericMode = body.genericMode === true;

  let resume: InterviewSession['resume'] = null;
  if (!genericMode) {
    if (typeof body.resumeId !== 'string' || !isUuid(body.resumeId)) {
      return fail(res, 'validation', 'Choose a resume or start an explicit general interview.');
    }
    try {
      const { admin } = await import('../_lib/supabaseAdmin.js');
      const { data } = await admin()
        .from('resumes')
        .select('id,content_hash,resume_data')
        .eq('id', body.resumeId)
        .eq('user_id', user.uid)
        .single();
      if (!data) return fail(res, 'not_found', 'That resume was not found.');
      const r = data as {
        id: string;
        content_hash: string;
        resume_data: {
          name?: string;
          title?: string;
          summary?: string;
          skills?: string[];
          projects?: string[];
          experience?: string[];
          achievements?: string[];
          education?: string[];
        };
      };
      resume = {
        resumeId: r.id,
        contentHash: r.content_hash ?? '',
        extractedAt: new Date().toISOString(),
        name: r.resume_data?.name ?? '',
        skills: r.resume_data?.skills ?? [],
        projects: r.resume_data?.projects ?? [],
        experience: r.resume_data?.experience ?? [],
        title: r.resume_data?.title ?? '',
        summary: r.resume_data?.summary ?? '',
        achievements: r.resume_data?.achievements ?? [],
        education: r.resume_data?.education ?? [],
      };
    } catch {
      return fail(res, 'upstream', 'Could not load that resume.', { retryable: true });
    }
  }

  // The candidate's stated target (experience, role, company type, focus
  // areas) is snapshotted with the session, like the resume. Best-effort: a
  // missing profile just means an uncalibrated interview.
  let candidate: CandidateProfile | null = null;
  try {
    const { admin } = await import('../_lib/supabaseAdmin.js');
    const { data: prof } = await admin().from('profiles').select('profile').eq('user_id', user.uid).maybeSingle();
    candidate = coerceCandidate((prof as { profile?: unknown } | null)?.profile);
  } catch {
    candidate = null;
  }

  try {
    const session = await createSession({ uid: user.uid, resume, genericMode, durationMinutes, inputMode, candidate });
    return ok(res, { session }, 201);
  } catch {
    return fail(res, 'upstream', 'Could not start a session.', { retryable: true });
  }
}
