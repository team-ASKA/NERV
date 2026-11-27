import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ok, methodNotAllowed } from '../_lib/respond.js';
import { serverConfig } from '../_lib/config.js';
import { dataBackend, hasSupabase } from '../_lib/supabaseAdmin.js';
import { hasQueue } from '../_lib/queue.js';
import { localAuthAllowed } from '../_lib/auth.js';
import { providerInfo } from '../_lib/llm.js';

/** Nonsecret capability booleans + reason codes. No credential details. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  const cfg = serverConfig();
  const reasons: Record<string, string> = {};
  if (!hasSupabase()) reasons.data = 'unconfigured-database';
  if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY) reasons.interview = 'unconfigured-model';
  if (!process.env.SARVAM_API_KEY) reasons.voice = 'browser-voice';
  const sttProvider = process.env.SARVAM_API_KEY ? 'sarvam' : process.env.GROQ_API_KEY ? 'groq-whisper' : 'on-device-whisper';
  ok(res, {
    auth: true,
    authMode: localAuthAllowed() ? 'local' : 'firebase',
    dataBackend: dataBackend(),
    ingestion: hasQueue() ? 'queue' : 'in-process',
    resume: hasSupabase(),
    interview: !reasons.interview,
    model: providerInfo(),
    report: hasSupabase(),
    voice: { tts: process.env.SARVAM_API_KEY ? 'sarvam' : 'browser', stt: sttProvider },
    expression: 'mediapipe-on-device',
    cloudExpression: false,
    demo: cfg.demoMode,
    reasons,
  });
}
