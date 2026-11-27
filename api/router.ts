/**
 * The one API function. Every /api/* request is rewritten here (vercel.json)
 * and dispatched to its handler in api/_routes/ by path, with `[param]`
 * segments copied into req.query, exactly as Vercel's file routing would.
 *
 * One function instead of one per file keeps the deployment under the Vercel
 * Hobby plan's 12-function limit. The local dev server dispatches through this
 * same file, so local and deployed routing cannot drift apart.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ROUTES, type Handler } from './_routes/table.js';

/** Static segments win over parameters; on a tie, the earlier table entry. */
function score(segments: string[]): number {
  return segments.filter((s) => !s.startsWith('[')).length;
}

const ORDERED = [...ROUTES].sort((a, b) => score(b.segments) - score(a.segments));

export function matchRoute(path: string): { handler: Handler; params: Record<string, string> } | null {
  const parts = path
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  for (const route of ORDERED) {
    if (route.segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      const seg = route.segments[i]!;
      if (seg.startsWith('[') && seg.endsWith(']')) params[seg.slice(1, -1)] = parts[i]!;
      else if (seg !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler: route.handler, params };
  }
  return null;
}

/** The API path after /api/, from the rewrite's query or the original URL. */
function apiPath(req: VercelRequest): string {
  const fromRewrite = req.query?.__path;
  const rewritten = Array.isArray(fromRewrite) ? fromRewrite.join('/') : fromRewrite;
  if (typeof rewritten === 'string' && rewritten) return rewritten;
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  return pathname.replace(/^\/api\/?/, '');
}

export default async function router(req: VercelRequest, res: VercelResponse) {
  const path = apiPath(req);
  const found = matchRoute(path);
  if (!found) {
    res.status(404).json({ error: { code: 'not_found', message: `No API route for /api/${path}` } });
    return;
  }
  const query = { ...(req.query ?? {}) } as Record<string, string | string[]>;
  delete query.__path;
  Object.assign(query, found.params);
  (req as { query: typeof query }).query = query;
  await found.handler(req, res);
}
