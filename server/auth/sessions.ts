/** Signed-in browsers. The cookie holds a random token; the database only has its hash. */

import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql, type Db } from '../db/index.js';
import type { Config } from '../config.js';
import { hashToken, markBrowser, newToken, readMark } from './tokens.js';

const DAY = 86_400;

/** Listeners notified whenever a user's other sessions are ended (e.g. live WebSockets). */
type EndedListener = (userId: string, keepSessionId: string | null) => void;
const endedListeners = new Set<EndedListener>();

export function onSessionsEnded(fn: EndedListener): () => void {
  endedListeners.add(fn);
  return () => endedListeners.delete(fn);
}

function notifySessionsEnded(userId: string, keepSessionId: string | null): void {
  for (const fn of endedListeners) fn(userId, keepSessionId);
}

/** [idle, absolute] seconds. Shorter for people who can see more. */
const LIFE = {
  admin: [DAY / 2, 7 * DAY],
  staff: [7 * DAY, 30 * DAY],
  student: [30 * DAY, 120 * DAY],
} as const;

/** __Host- ties the cookie to this exact site over HTTPS. Plain http is for development only. */
export const cookieName = (cfg: Config): string => (cfg.publicUrl.startsWith('https://') ? '__Host-nerv' : 'nerv_session');

const options = (cfg: Config, maxAge: number) => ({
  path: '/',
  httpOnly: true,
  secure: cfg.publicUrl.startsWith('https://'),
  // Nothing on another site can make a signed-in request.
  sameSite: 'strict' as const,
  maxAge,
});

// ---------------------------------------------------------------------------
// Browsers someone has signed in with before
// ---------------------------------------------------------------------------
// Wrong passwords lock an account, and anyone who knows a phone number can send
// wrong passwords. A browser its owner has used before is counted by itself, so
// a stranger's guesses never lock the owner out.

const knownName = (cfg: Config): string => (cfg.publicUrl.startsWith('https://') ? '__Host-nerv-known' : 'nerv_known');
const KNOWN_SECONDS = 365 * DAY;

/** This browser's own mark, when it was given to this very person. */
export const knownBrowser = (cfg: Config, req: FastifyRequest, userId: string): string | null =>
  readMark(cfg.secret, userId, req.cookies?.[knownName(cfg)] ?? '');

async function lifeOf(db: Db, userId: string): Promise<readonly [number, number]> {
  const r = await db.one<{ platform_role: string | null; staff: boolean }>(sql`
    select u.platform_role, exists (select 1 from members m where m.user_id = u.id and m.role <> 'student' and m.status <> 'left') as staff
      from users u where u.id = ${userId}`);
  return r?.platform_role ? LIFE.admin : r?.staff ? LIFE.staff : LIFE.student;
}

export async function startSession(
  db: Db, cfg: Config, req: FastifyRequest, reply: FastifyReply, userId: string, o: { mfa?: boolean } = {},
): Promise<void> {
  const token = newToken();
  const [idle, absolute] = await lifeOf(db, userId);
  const created = await db.one<{ id: string }>(sql`insert into auth_sessions (user_id, token_hash, user_agent, ip, mfa_at, expires_at) values (
    ${userId}, ${hashToken(token)}, ${String(req.headers['user-agent'] ?? '').slice(0, 300)}, ${req.ip ?? ''},
    ${o.mfa ? new Date().toISOString() : null}, now() + make_interval(secs => ${idle})) returning id`);
  // Only one active sign-in per account: signing in here signs out every other device immediately.
  await db.run(sql`delete from auth_sessions where user_id = ${userId} and id <> ${created!.id}`);
  await db.run(sql`update users set last_login_at = now() where id = ${userId}`);
  // A new sign-in in the same browser also replaces any previous account's session.
  const old = readToken(cfg, req);
  if (old) await db.run(sql`delete from auth_sessions where token_hash = ${hashToken(old)} and id <> ${created!.id}`);
  notifySessionsEnded(userId, created!.id);
  reply.setCookie(cookieName(cfg), token, options(cfg, absolute));
  if (!knownBrowser(cfg, req, userId)) reply.setCookie(knownName(cfg), markBrowser(cfg.secret, userId), options(cfg, KNOWN_SECONDS));
}

/** Both cookies need every attribute they were set with, or the browser keeps them. */
export function clearCookies(cfg: Config, reply: FastifyReply, o: { known?: boolean } = {}): void {
  reply.clearCookie(cookieName(cfg), options(cfg, 0));
  if (o.known) reply.clearCookie(knownName(cfg), options(cfg, 0));
}

export function readToken(cfg: Config, req: FastifyRequest): string | null {
  const v = req.cookies?.[cookieName(cfg)];
  return v && /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
}

/** Keeps an active session alive, up to its absolute end. Called at most every five minutes. */
export async function touchSession(db: Db, req: FastifyRequest, sessionId: string, userId: string): Promise<void> {
  const [idle, absolute] = await lifeOf(db, userId);
  await db.run(sql`update auth_sessions set last_seen_at = now(), ip = ${req.ip ?? ''},
    expires_at = least(created_at + make_interval(secs => ${absolute}), now() + make_interval(secs => ${idle})) where id = ${sessionId}`);
}

export async function endSession(db: Db, cfg: Config, reply: FastifyReply, sessionId: string): Promise<void> {
  await db.run(sql`delete from auth_sessions where id = ${sessionId}`);
  clearCookies(cfg, reply);
}

export async function endOtherSessions(db: Db, userId: string, keep: string | null): Promise<number> {
  const n = await db.run(keep ? sql`delete from auth_sessions where user_id = ${userId} and id <> ${keep}` : sql`delete from auth_sessions where user_id = ${userId}`);
  notifySessionsEnded(userId, keep);
  return n;
}

/** "Chrome on Android", for the list of signed-in devices. */
export function describeAgent(ua: string): string {
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : '';
  const app = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [app, os].filter(Boolean).join(' on ') || 'Unknown browser';
}
