/**
 * Who is calling and what they may do.
 *
 * Read from the database on every request, in one query, so pausing a student
 * or revoking a phone takes effect on their next request.
 */

import type { FastifyRequest } from 'fastify';
import { ApiError, conflict, forbidden, invalid, notFound } from './errors.js';
import { sql, type Db, json } from './db/index.js';
import type { Sql } from './db/sql.js';
import type { Config } from './config.js';
import { indiaDate } from './lib/time.js';
import type { LimitName } from './lib/limits.js';
import { CONSENT_VERSION } from '../shared/legal.js';
import type { FairPlay } from '../shared/watch.js';

export interface Institute {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  seat_limit: number;
  max_devices: number;
  daily_sessions: number;
  total_sessions: number;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  fair_play: FairPlay;
  /** Interviewers notice how a student comes across. */
  moods: boolean;
  /** The sound of answers in full interviews is kept for a while. */
  keep_sound: boolean;
  created_at: string;
}

export interface Batch {
  id: string;
  institute_id: string;
  name: string;
  course: string | null;
  starts_on: string;
  ends_on: string;
  join_code: string | null;
  join_open: boolean;
  archived_at: string | null;
}

export type MemberStatus = 'invited' | 'requested' | 'active' | 'paused' | 'left';
export type ConsentStatus = 'needed' | 'self' | 'guardian_pending' | 'guardian_confirmed';

export interface Member {
  id: string;
  institute_id: string;
  user_id: string | null;
  role: 'owner' | 'teacher' | 'student';
  status: MemberStatus;
  name: string;
  email: string | null;
  phone: string | null;
  roll_no: string;
  batch_id: string | null;
  course: string | null;
  guardian_name: string | null;
  guardian_contact: string | null;
  consent_status: ConsentStatus;
  consent_version: string | null;
  consent_at: string | null;
  notes: string;
  all_batches: boolean;
  request: { name?: string; phone?: string | null; email?: string | null; rollNo?: string; listed?: boolean } | null;
  joined_at: string | null;
  /** The account was deleted: this entry has no name and nobody can use it again. */
  erased_at: string | null;
  created_at: string;
}

export interface Caller {
  sessionId: string;
  user: { id: string; name: string; email: string | null; phone: string | null; platformRole: 'admin' | 'reviewer' | null; hasTotp: boolean };
  /** Entered a second factor in this session. */
  mfa: boolean;
  deviceId: string | null;
  /** Seconds for which the device's proof still counts. */
  deviceFor: number;
  member: Member | null;
  institute: Institute | null;
  batch: Batch | null;
}

/**
 * public    nobody needs to be signed in; the handler checks what it must
 * account   signed in; one's own settings and past work
 * learner   may practise now: active, consent given, registered device
 * staff     teachers and owners, or an administrator acting for an institute
 * owner     owners and administrators
 * reviewer  looks after questions and lessons: administrators and reviewers
 * admin     runs the platform
 */
export type Gate = 'public' | 'account' | 'learner' | 'staff' | 'owner' | 'reviewer' | 'admin';

declare module 'fastify' {
  interface FastifyRequest {
    caller: Caller | null;
  }
  interface FastifyContextConfig {
    /** Required on every API route; the server will not start without it. */
    gate?: Gate;
    limit?: LimitName;
    /** Health checks and the like stay out of the log. */
    quiet?: boolean;
  }
}

interface CallerRow {
  session_id: string;
  mfa_at: string | null;
  device_id: string | null;
  device_for: number;
  stale: boolean;
  u: { id: string; name: string; email: string | null; phone: string | null; platform_role: 'admin' | 'reviewer' | null; has_totp: boolean };
  m: Member | null;
  i: Institute | null;
  b: Batch | null;
}

export async function loadCaller(db: Db, tokenHash: string): Promise<{ caller: Caller; stale: boolean } | null> {
  const r = await db.one<CallerRow>(sql`
    select s.id as session_id, s.mfa_at, d.id as device_id,
           case when d.id is null or s.device_ok_until is null then 0 else greatest(0, ceil(extract(epoch from s.device_ok_until - now())))::int end as device_for,
           s.last_seen_at < now() - interval '5 minutes' as stale,
           jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'phone', u.phone,
                              'platform_role', u.platform_role, 'has_totp', u.totp_enabled_at is not null) as u,
           to_jsonb(m) as m, to_jsonb(i) as i, to_jsonb(b) as b
      from auth_sessions s
      join users u on u.id = s.user_id and u.disabled_at is null
      left join devices d on d.id = s.device_id and d.status = 'active'
      left join members m on m.user_id = u.id and m.status <> 'left'
      left join institutes i on i.id = m.institute_id
      left join batches b on b.id = m.batch_id
     where s.token_hash = ${tokenHash} and s.expires_at > now()`);
  if (!r) return null;
  return {
    stale: r.stale,
    caller: {
      sessionId: r.session_id,
      user: { id: r.u.id, name: r.u.name, email: r.u.email, phone: r.u.phone, platformRole: r.u.platform_role, hasTotp: r.u.has_totp },
      mfa: r.mfa_at !== null,
      deviceId: r.device_id,
      deviceFor: r.device_for,
      member: r.m,
      institute: r.i,
      batch: r.b,
    },
  };
}

/** The caller, on routes whose gate guarantees one. */
export function who(req: FastifyRequest): Caller {
  if (!req.caller) throw new ApiError('unauthorized', 'Sign in to continue.');
  return req.caller;
}

export type Block = { code: 'no_access' | 'consent_required' | 'device_required'; message: string };

/** Having agreed to an earlier wording is not enough: they read the present one before they go on. */
export const consentOf = (m: Pick<Member, 'consent_status' | 'consent_version'>): ConsentStatus => (m.consent_version === CONSENT_VERSION ? m.consent_status : 'needed');

/** Why this person may not practise now, or null. The page explains it, and the gate refuses for the same reason. */
export function learnerBlock(c: Caller, now = Date.now()): Block | null {
  const m = c.member;
  if (!m) return c.user.platformRole ? null : { code: 'no_access', message: 'Open the join link your teacher sent you.' };
  if (m.status === 'requested') return { code: 'no_access', message: 'Your teacher has not approved you yet. Ask them to open their student list.' };
  if (m.status !== 'active' || c.institute?.status !== 'active') return { code: 'no_access', message: 'Your access is paused. Ask your teacher.' };
  if (m.role !== 'student') return null;
  const today = indiaDate(now);
  if (!c.batch) return { code: 'no_access', message: 'You are not in a batch yet. Ask your teacher to add you to one.' };
  if (today < c.batch.starts_on) return { code: 'no_access', message: `Your course starts on ${readableDate(c.batch.starts_on)}.` };
  if (today > c.batch.ends_on) return { code: 'no_access', message: 'Your course has ended. You can still read your reports.' };
  const consent = consentOf(m);
  if (consent === 'needed') return { code: 'consent_required', message: 'Finish the consent step first.' };
  if (consent === 'guardian_pending') return { code: 'consent_required', message: 'Waiting for your teacher to confirm your guardian’s permission.' };
  if (!c.deviceFor) return { code: 'device_required', message: 'Use the device registered to your account.' };
  return null;
}

export const readableDate = (d: string): string =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Throws unless this caller may use a route with this gate. */
export function checkGate(gate: Gate, c: Caller | null, cfg: Pick<Config, 'adminMfa'>): void {
  if (gate === 'public') return;
  if (!c) throw new ApiError('unauthorized', 'Sign in to continue.');
  if (gate === 'account') return;

  const platform = (roles: Array<'admin' | 'reviewer'>): boolean => {
    if (!c.user.platformRole || !roles.includes(c.user.platformRole)) return false;
    if (cfg.adminMfa && !c.user.hasTotp) throw new ApiError('mfa_setup_required', 'Set up an authenticator app before using these pages.');
    if (cfg.adminMfa && !c.mfa) throw new ApiError('mfa_required', 'Sign in again with your authenticator code.');
    return true;
  };
  // The page simply does not exist for anyone else.
  if (gate === 'admin') {
    if (platform(['admin'])) return;
    throw notFound();
  }
  if (gate === 'reviewer') {
    if (platform(['admin', 'reviewer'])) return;
    throw notFound();
  }
  if (gate === 'staff' || gate === 'owner') {
    if (platform(['admin'])) return;
    const m = c.member;
    if (!m || m.role === 'student') throw notFound();
    if (m.status !== 'active' || c.institute?.status !== 'active') throw new ApiError('no_access', 'Your institute’s access is paused.');
    if (gate === 'owner' && m.role !== 'owner') throw forbidden('Only the institute owner can do that.');
    return;
  }

  const block = learnerBlock(c);
  if (block) throw new ApiError(block.code, block.message);
}

// ---------------------------------------------------------------------------
// Institute staff
// ---------------------------------------------------------------------------

export interface Scope {
  instituteId: string;
  /** The only batches this teacher sees, or null for all of them. */
  batches: string[] | null;
  /** Owner or administrator: may change staff and settings. */
  manage: boolean;
}

/**
 * What a staff request covers. Teachers and owners get their own institute
 * whatever they send; only an administrator may name another with ?institute=.
 */
export async function scopeOf(db: Db, req: FastifyRequest): Promise<Scope> {
  const c = who(req);
  const m = c.member;
  const asked = (req.query as { institute?: unknown } | undefined)?.institute;
  // An administrator who also teaches somewhere still gets the institute they asked for.
  if (c.user.platformRole === 'admin' && typeof asked === 'string') {
    if (!/^[0-9a-f-]{36}$/i.test(asked) || !(await db.one(sql`select 1 as ok from institutes where id = ${asked}`))) throw notFound('That institute');
    return { instituteId: asked, batches: null, manage: true };
  }
  if (m && m.role !== 'student') {
    const batches = m.role === 'owner' || m.all_batches
      ? null
      : (await db.many<{ batch_id: string }>(sql`select batch_id from batch_staff where member_id = ${m.id}`)).map((r) => r.batch_id);
    return { instituteId: m.institute_id, batches, manage: m.role === 'owner' };
  }
  throw invalid('Choose an institute.');
}

/** The condition that keeps every staff query inside its scope. `m` is the members table. */
export const inScope = (s: Scope): Sql =>
  s.batches ? sql`m.institute_id = ${s.instituteId} and m.batch_id = any(${s.batches}::uuid[])` : sql`m.institute_id = ${s.instituteId}`;

/** One student this teacher may see. Anyone else's id is simply not found. Locked by whoever is about to change it. */
export async function studentIn(db: Db, s: Scope, memberId: string, lock = false): Promise<Member> {
  const m = await db.one<Member>(sql`select m.* from members m where m.id = ${memberId} and m.role = 'student' and ${inScope(s)} ${lock ? sql`for update` : sql``}`);
  if (!m) throw notFound('That student');
  return m;
}

/**
 * The entry of someone who has left still names their account, and that account
 * may belong to another institute by now. Staff can bring them back, nothing else.
 */
export function stillHere(m: Member): void {
  notErased(m);
  if (m.status === 'left') throw conflict('They have left. Bring them back first.');
}
export function notErased(m: Member): void {
  if (m.erased_at) throw conflict('Their account was deleted, so there is nothing to bring back. Add them again instead.');
}

/**
 * How someone signs in may be changed by the institute they have joined. Not by
 * one they only asked to join, and not when they also help to run the platform:
 * an institute must not be able to take over such an account.
 */
export async function ownsSignIn(db: Db, m: Member): Promise<void> {
  stillHere(m);
  if (m.status === 'requested') throw conflict('Approve them first.');
  if (m.user_id && (await db.one(sql`select 1 as ok from users where id = ${m.user_id} and platform_role is not null`))) {
    throw forbidden('They also help to run the platform, so only they can change how they sign in.');
  }
}

export async function batchIn(db: Db, s: Scope, batchId: string): Promise<Batch> {
  const b = await db.one<Batch>(sql`select * from batches where id = ${batchId} and institute_id = ${s.instituteId}
    ${s.batches ? sql`and id = any(${s.batches}::uuid[])` : sql``}`);
  if (!b) throw notFound('That batch');
  return b;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export interface AuditEntry {
  action: string;
  instituteId?: string | null;
  memberId?: string | null;
  detail?: Record<string, unknown>;
  /** Who did it, when they were not signed in yet. */
  actor?: { id: string; name: string };
}

/** For paging the log. A bulk change writes many rows with one time, so the last row shown is the mark, not its time. */
export const olderThan = (id: string) => sql`(l.created_at, l.id) < (select created_at, id from audit_log where id = ${id})`;

/** Records who did what, inside the same transaction as the change when one is passed. */
export async function audit(db: Db, req: FastifyRequest, e: AuditEntry): Promise<void> {
  const u = e.actor ?? req.caller?.user;
  await db.run(sql`insert into audit_log (actor_id, actor_name, institute_id, member_id, action, detail, ip) values (
    ${u?.id ?? null}, ${u?.name || req.caller?.user.email || req.caller?.user.phone || ''}, ${e.instituteId ?? null}, ${e.memberId ?? null},
    ${e.action}, ${json(e.detail ?? {})}, ${req.ip ?? ''})`);
}
