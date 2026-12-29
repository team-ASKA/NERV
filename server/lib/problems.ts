/** Groups server errors so an administrator sees each problem once, with a count. */

import { createHash } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { sql, type Db } from '../db/index.js';

async function record(db: Db, place: string, message: string, at: string, requestId: string | null): Promise<void> {
  const fingerprint = createHash('sha256').update(`${place}|${message}|${at}`).digest('hex').slice(0, 24);
  await db.run(sql`
    insert into server_errors (fingerprint, place, message, request_id) values (${fingerprint}, ${place.slice(0, 160)}, ${`${message}${at ? ` (${at})` : ''}`}, ${requestId})
    on conflict (fingerprint) do update set count = server_errors.count + 1, last_at = now(), request_id = excluded.request_id`);
}

export async function recordError(db: Db, place: string, err: unknown, requestId: string | null = null): Promise<void> {
  const e = err as Error;
  // Values inside messages (ids, numbers, quoted text) would make every error look new, and may be personal.
  const message = String(e?.message ?? err).replace(/["'`][^"'`]{0,200}["'`]/g, '…').replace(/[0-9a-f-]{16,}|\d+/gi, '#').slice(0, 300);
  const at = String(e?.stack ?? '').split('\n').find((l) => /server|shared/.test(l))?.trim().replace(/.*[\\/](server|shared)/, '$1').slice(0, 120) ?? '';
  await record(db, place, message, at, requestId);
}

/** For trouble that is worked around, in words for the administrator: students get a lesser service, and nobody would know. */
export type Tell = (place: string, message: string) => void;

const ONCE_IN_MS = 60_000;

/** The same thing is written down at most once a minute, however many students run into it. */
export function teller(db: Db, log: FastifyBaseLogger): Tell {
  const last = new Map<string, number>();
  return (place, message) => {
    const now = Date.now();
    if (now - (last.get(message) ?? 0) < ONCE_IN_MS) return;
    if (last.size > 200) last.clear();
    last.set(message, now);
    log.warn({ place }, message);
    record(db, place, message, '', null).catch((err: Error) => log.warn({ err }, 'a problem was not written down'));
  };
}
