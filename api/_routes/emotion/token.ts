import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { enforce } from '../../_lib/rateLimit.js';

/**
 * Mints a short-lived Hume access token via OAuth2 client-credentials so the
 * browser never sees HUME_API_KEY / HUME_SECRET_KEY. The client uses the
 * returned token to open the expression-measurement stream.
 *
 * Returns { available:false } (200) when keys are absent — the client then
 * shows an honest "emotion unavailable" state rather than fabricating scores.
 */

const HUME_TOKEN_URL = 'https://api.hume.ai/oauth2-cc/token';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // This endpoint hands out a working Hume credential. Unauthenticated it is a
  // leaked secret with extra steps: anyone could bill our Hume account from
  // their own page. Both verbs mint, so both are gated.
  const authedUser = await requireUser(req, res);
  if (!authedUser) return;

  if (!(await enforce(req, res, 'emotionToken', authedUser.uid))) return;

  const apiKey = process.env.HUME_API_KEY;
  const secretKey = process.env.HUME_SECRET_KEY;

  if (!apiKey || !secretKey) {
    return res.status(200).json({ available: false, reason: 'unconfigured' });
  }

  // Explicit cloud opt-in (E01): camera permission alone is NOT consent.
  // The client must send { cloudConsent: true } for the current session, and
  // that choice is recorded server-side in preferences/profile.
  const consent = (req.body as { cloudConsent?: unknown } | undefined)?.cloudConsent === true
    || req.query.cloudConsent === 'true';
  if (!consent) {
    return res.status(200).json({ available: false, reason: 'consent-required' });
  }

  try {
    const basic = Buffer.from(`${apiKey}:${secretKey}`).toString('base64');
    const r = await fetch(HUME_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }).toString(),
    });

    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      console.error('[emotion/token] Hume error', r.status, detail.slice(0, 200));
      return res.status(200).json({ available: false, error: `Hume ${r.status}` });
    }

    const data = (await r.json()) as
      | { access_token?: string; token_type?: string; expires_in?: number }
      | null;
    const accessToken = data?.access_token;
    if (!accessToken) {
      return res.status(200).json({ available: false, error: 'No access token returned' });
    }

    // Token is sensitive: no-store, never logged. Client must not print it.
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      available: true,
      accessToken,
      tokenType: data?.token_type || 'Bearer',
      expiresIn: data?.expires_in ?? 1800,
    });
  } catch (err) {
    console.error('[emotion/token] error:', (err as Error)?.message);
    return res.status(200).json({ available: false, error: (err as Error)?.message });
  }
}
