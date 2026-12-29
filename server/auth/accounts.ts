/** Things several account routes need: the lockout, creating a user, reset links. */

import { ApiError, conflict, invalid } from '../errors.js';
import { isUniqueViolation, sql, type Db } from '../db/index.js';
import { passwordProblem } from './passwords.js';
import { hashToken, newToken } from './tokens.js';

const FREE_TRIES = 8;

/** Seconds this email or phone must wait, or 0. The same for accounts that do not exist. */
export async function lockedFor(db: Db, login: string): Promise<number> {
  // Counted by the clock that set it: the database may run on another machine.
  const r = await db.one<{ seconds: number }>(sql`
    select ceil(extract(epoch from locked_until - now()))::int as seconds from login_failures where login_hash = ${hashToken(login)} and locked_until > now()`);
  return r?.seconds ?? 0;
}

/** Five minutes after eight wrong passwords, doubling up to an hour. Forgotten after a day. */
export async function countFailure(db: Db, login: string): Promise<void> {
  await db.run(sql`
    insert into login_failures as f (login_hash) values (${hashToken(login)})
    on conflict (login_hash) do update set
      count = case when f.last_at < now() - interval '1 day' then 1 else f.count + 1 end,
      last_at = now(),
      locked_until = case when f.last_at >= now() - interval '1 day' and f.count + 1 >= ${FREE_TRIES}
        then now() + make_interval(mins => least(60, 5 * (2 ^ least(6, f.count + 1 - ${FREE_TRIES}))::int)) end`);
}

export const clearFailures = (db: Db, logins: Array<string | null>): Promise<number> =>
  db.run(sql`delete from login_failures where login_hash = any(${logins.filter((l): l is string => Boolean(l)).map(hashToken)}::text[])`);

export interface NewUser {
  name: string;
  email: string | null;
  phone: string | null;
  /**
   * Made with hashPassword before any transaction begins. That takes a while,
   * and a transaction holds one of a few connections: a class joining together
   * would otherwise stop everybody else.
   */
  passwordHash: string;
}

export function checkPassword(password: string, about: { name?: string | null; email?: string | null; phone?: string | null }, staff: boolean): void {
  const problem = passwordProblem(password, about, staff);
  if (problem) throw invalid(problem, 'password');
}

export async function createUser(db: Db, u: NewUser): Promise<string> {
  try {
    const r = await db.one<{ id: string }>(sql`
      insert into users (name, email, phone, password_hash, password_changed_at)
      values (${u.name}, ${u.email}, ${u.phone}, ${u.passwordHash}, now()) returning id`);
    return r!.id;
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('There is already an account with that email or phone number. Sign in first, then open this link again.');
    throw err;
  }
}

export type LinkKind = 'reset' | 'mfa';

export async function issueLink(db: Db, userId: string, kind: LinkKind, minutes: number, createdBy: string | null = null): Promise<string> {
  const token = newToken();
  // Only the newest link works.
  await db.run(sql`delete from user_tokens where user_id = ${userId} and kind = ${kind}`);
  await db.run(sql`insert into user_tokens (user_id, kind, token_hash, created_by, expires_at)
    values (${userId}, ${kind}, ${hashToken(token)}, ${createdBy}, now() + make_interval(mins => ${minutes}))`);
  return token;
}

export interface LinkUser {
  token_id: string;
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  staff: boolean;
  totp_enabled_at: string | null;
}

const BAD_LINK = 'That link has expired or was already used. Ask for a new one.';

export async function readLink(db: Db, token: string, kind: LinkKind): Promise<LinkUser> {
  const u = await db.one<LinkUser>(sql`
    select t.id as token_id, u.id, u.name, u.email, u.phone, u.totp_enabled_at,
           (u.platform_role is not null or exists (select 1 from members m where m.user_id = u.id and m.role <> 'student' and m.status <> 'left')) as staff
      from user_tokens t join users u on u.id = t.user_id and u.disabled_at is null
     where t.token_hash = ${hashToken(token)} and t.kind = ${kind} and t.used_at is null and t.expires_at > now()`);
  if (!u) throw new ApiError('validation', kind === 'mfa' ? 'That took too long. Sign in again.' : BAD_LINK);
  return u;
}

/** True for the first use only. */
export const spendLink = async (db: Db, tokenId: string): Promise<boolean> =>
  (await db.run(sql`update user_tokens set used_at = now() where id = ${tokenId} and used_at is null`)) === 1;
