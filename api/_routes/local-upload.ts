import type { VercelRequest, VercelResponse } from '@vercel/node';
import { consumeUploadToken, writeLocalObject } from '../_lib/localDb.js';
import { isLocalData } from '../_lib/supabaseAdmin.js';
import { MAX_UPLOAD_BYTES } from '../../shared/ingestion.js';

/**
 * PUT /api/local-upload?token= — the local backend's stand-in for a Supabase
 * Storage signed upload URL. The token is minted by /api/resume/upload-url,
 * names the exact object path, and is single use.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isLocalData()) return res.status(404).json({ error: 'Not found' });
  if (req.method !== 'PUT' && req.method !== 'POST') return res.status(405).json({ error: 'Use PUT.' });

  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const target = consumeUploadToken(token);
  if (!target) return res.status(403).json({ error: 'That upload link has expired. Please try again.' });

  const body = req.body as unknown;
  const bytes = Buffer.isBuffer(body) ? body : body instanceof Uint8Array ? Buffer.from(body) : null;
  if (!bytes || bytes.length === 0) return res.status(400).json({ error: 'The upload was empty.' });
  if (bytes.length > MAX_UPLOAD_BYTES) return res.status(413).json({ error: 'That file is too large.' });

  writeLocalObject(target.bucket, target.path, bytes);
  return res.status(200).json({ Key: `${target.bucket}/${target.path}` });
}
