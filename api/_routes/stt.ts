import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../_lib/auth.js';
import { enforce } from '../_lib/rateLimit.js';
import { fail, ok, methodNotAllowed } from '../_lib/respond.js';
import { serverConfig } from '../_lib/config.js';

/**
 * Sarvam STT proxy. Bounded input (4.5MB base64 ≈ 90s mono 16k PCM), explicit
 * model config, classified errors. Provider failure is NEVER silence: the
 * client keeps the captured answer and offers retry/typed recovery.
 */

const SARVAM_STT_URL = 'https://api.sarvam.ai/speech-to-text';
const GROQ_STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

/** Groq Whisper — used when no Sarvam key is set but a Groq key is. */
async function groqTranscribe(buf: Buffer, mimeType: string, signal: AbortSignal, keyterms: string[] = []): Promise<Response> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buf)], { type: mimeType }), 'recording.wav');
  form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
  form.append('language', 'en');
  form.append('response_format', 'json');
  form.append('temperature', '0');
  // Whisper's prompt biases spelling toward these words (kept well under its limit).
  if (keyterms.length) form.append('prompt', `Interview answer mentioning: ${keyterms.join(', ')}.`.slice(0, 600));
  return fetch(GROQ_STT_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
    signal,
  });
}

function sttProvider(): 'sarvam' | 'groq' | null {
  if (process.env.SARVAM_API_KEY) return 'sarvam';
  if (process.env.GROQ_API_KEY && process.env.STT_PROVIDER !== 'local') return 'groq';
  return null;
}
const MAX_BASE64_CHARS = 6_000_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    return ok(res, { configured: sttProvider() !== null, provider: sttProvider() ?? 'browser' });
  }
  if (req.method !== 'POST') return methodNotAllowed(res, ['GET', 'POST']);

  const authedUser = await requireUser(req, res);
  if (!authedUser) return;
  if (!(await enforce(req, res, 'stt', authedUser.uid))) return;

  const cfg = serverConfig();
  const { audio, mimeType, languageCode, keyterms: rawTerms } = (req.body || {}) as {
    audio?: unknown;
    mimeType?: unknown;
    languageCode?: unknown;
    keyterms?: unknown;
  };
  const keyterms = Array.isArray(rawTerms)
    ? rawTerms.filter((t): t is string => typeof t === 'string' && t.trim().length > 1 && t.length <= 64).slice(0, 50)
    : [];

  const provider = sttProvider();
  if (!provider) {
    // The client transcribes on-device (Whisper WASM) when it sees this.
    return ok(res, { transcript: '', degraded: true, code: 'unconfigured' });
  }
  if (typeof audio !== 'string' || !audio) return fail(res, 'validation', 'audio (base64 string) is required.');
  if (audio.length > MAX_BASE64_CHARS) {
    return fail(res, 'payload_too_large', 'That recording is too long. Keep answers under 90 seconds.');
  }
  if (typeof mimeType === 'string' && !/^(audio|video)\/[a-z0-9.+-]+$/i.test(mimeType)) {
    return fail(res, 'validation', 'Unsupported audio type.');
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const base64 = audio.includes(',') ? audio.split(',')[1]! : audio;
    const buf = Buffer.from(base64, 'base64');
    if (buf.length > 4_500_000) {
      return fail(res, 'payload_too_large', 'That recording is too long. Keep answers under 90 seconds.');
    }

    const type = typeof mimeType === 'string' ? mimeType : 'audio/wav';
    let r: Response;
    if (provider === 'groq') {
      r = await groqTranscribe(buf, type, ctrl.signal, keyterms);
    } else {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(buf)], { type }), 'recording.wav');
      form.append('model', cfg.sarvamSttModel);
      if (/^saaras/i.test(cfg.sarvamSttModel)) form.append('mode', 'transcribe');
      if (keyterms.length && /^saaras:v4/i.test(cfg.sarvamSttModel)) form.append('keyterms', JSON.stringify(keyterms));
      form.append('language_code', typeof languageCode === 'string' ? languageCode : 'en-IN');
      r = await fetch(SARVAM_STT_URL, {
        method: 'POST',
        headers: { 'api-subscription-key': process.env.SARVAM_API_KEY! },
        body: form,
        signal: ctrl.signal,
      });
      // A failing Sarvam account should not end the answer if Groq can take it.
      if (!r.ok) console.error(`[stt] Sarvam HTTP ${r.status}: ${(await r.clone().text().catch(() => '')).slice(0, 300)}`);
      if (!r.ok && r.status !== 429 && process.env.GROQ_API_KEY) {
        r = await groqTranscribe(buf, type, ctrl.signal, keyterms);
      }
    }

    if (!r.ok) {
      if (r.status === 429) return fail(res, 'rate_limited', 'Transcription is busy. Your answer is kept — retry shortly.', { retryable: true, retryAfterSeconds: 5 });
      return fail(res, 'upstream', 'Transcription failed. Your answer is kept — retry or type it.', { retryable: r.status >= 500 });
    }
    const data = (await r.json()) as { transcript?: unknown; text?: unknown } | null;
    const transcript = typeof data?.transcript === 'string' ? data.transcript : typeof data?.text === 'string' ? data.text : '';
    return ok(res, { transcript });
  } catch {
    if (ctrl.signal.aborted) return fail(res, 'upstream', 'Transcription timed out. Your answer is kept — retry or type it.', { retryable: true });
    return fail(res, 'upstream', 'Transcription failed. Your answer is kept — retry or type it.', { retryable: true });
  } finally {
    clearTimeout(timer);
  }
}
