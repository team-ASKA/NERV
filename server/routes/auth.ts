/** Signing in and out, passwords, the second factor, and the list of signed-in browsers. */

import { Type } from 'typebox';
import { audit, who } from '../access.js';
import { checkPassword, clearFailures, countFailure, issueLink, lockedFor, readLink, spendLink } from '../auth/accounts.js';
import { hashPassword, pretendToVerify, verifyPassword } from '../auth/passwords.js';
import { describeAgent, endOtherSessions, endSession, knownBrowser, startSession } from '../auth/sessions.js';
import { hashToken, newCode, seal, showCode, cleanCode, unseal } from '../auth/tokens.js';
import { matchTotp, newTotpSecret, totpUri } from '../auth/totp.js';
import { sql, type Db } from '../db/index.js';
import { ApiError, conflict, forbidden, invalid, notFound, tooMany } from '../errors.js';
import { cleanLogin } from '../lib/contact.js';
import { LIMITS, addressKey } from '../lib/limits.js';
import type { App, Services } from '../services.js';
import { IdParams, Password, Text } from './schemas.js';
import type * as V from '../../shared/views.js';

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
const WRONG = 'That sign-in did not match. Check both and try again.';

interface UserRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  platform_role: string | null;
  disabled_at: string | null;
  totp_secret: string | null;
  totp_enabled_at: string | null;
  recovery_codes: string[];
}

export function authRoutes(app: App, s: Services): void {
  const { db, cfg, limiter, mail } = s;
  const door = { gate: 'public', limit: 'door' } as const;
  const userRow = (id: string) => db.one<UserRow>(sql`select * from users where id = ${id}`).then((u) => u!);

  app.post('/auth/login', { config: door, schema: { body: Type.Object({ login: Text(254, 1), password: Password }) } }, async (req, reply) => {
    const key = cleanLogin(req.body.login);
    if (!key) throw invalid('Enter your email address or your ten digit mobile number.', 'login');
    const login = 'email' in key ? key.email : key.phone;
    const u = await db.one<UserRow>('email' in key ? sql`select * from users where email = ${key.email}` : sql`select * from users where phone = ${key.phone}`);
    // Their own browser has a count of its own. Whoever guesses from elsewhere only locks out other strangers.
    const known = u ? knownBrowser(cfg, req, u.id) : null;
    const count = known ? `${u!.id} ${known}` : login;
    limiter.enforce(`login:${count}`, LIMITS.signIn, 'Too many tries. Wait a minute and try again.');
    const from = `wrong:${addressKey(req.ip)}`;
    const wait = (await lockedFor(db, count)) || (known ? 0 : limiter.wait(from, LIMITS.wrongSignIn));
    if (wait) throw tooMany(wait, `Too many wrong passwords. Try again in ${plural(Math.ceil(wait / 60), 'minute')}, or ask your teacher for a reset link.`);

    const check = u?.password_hash ? await verifyPassword(req.body.password, u.password_hash) : (await pretendToVerify(req.body.password), { ok: false, stale: false });
    if (!u || !check.ok) {
      await countFailure(db, count);
      limiter.hit(from, LIMITS.wrongSignIn);
      throw new ApiError('unauthorized', WRONG);
    }
    if (u.disabled_at) throw forbidden('This account is closed. Contact your institute.');
    await clearFailures(db, known ? [count] : [u.email, u.phone]);
    if (check.stale) await db.run(sql`update users set password_hash = ${await hashPassword(req.body.password)} where id = ${u.id}`);
    if (u.totp_enabled_at) return { next: 'code' as const, ticket: await issueLink(db, u.id, 'mfa', 5) };
    await startSession(db, cfg, req, reply, u.id);
    return { next: 'home' as const };
  });

  app.post('/auth/code', { config: door, schema: { body: Type.Object({ ticket: Text(100, 20), code: Text(20, 6) }) } }, async (req, reply) => {
    const link = await readLink(db, req.body.ticket, 'mfa');
    await codesLeft(link.id);
    const tries = await db.one<{ attempts: number }>(sql`update user_tokens set attempts = attempts + 1 where id = ${link.token_id} returning attempts`);
    if ((tries?.attempts ?? 99) > 6) {
      await spendLink(db, link.token_id);
      throw new ApiError('unauthorized', 'Too many wrong codes. Sign in again.');
    }
    if (!(await secondFactor(await userRow(link.id), req.body.code))) throw new ApiError('unauthorized', 'That code is not right. Use the newest one in your app.');
    await clearFailures(db, [codeCount(link.id)]);
    if (!(await spendLink(db, link.token_id))) throw new ApiError('unauthorized', 'That sign-in was already used. Start again.');
    await startSession(db, cfg, req, reply, link.id, { mfa: true });
    return { next: 'home' as const };
  });

  // Whoever gets this far knows the password, and could ask for a new ticket for every six guesses. So wrong codes count for the account.
  const codeCount = (userId: string) => `code ${userId}`;
  async function codesLeft(userId: string): Promise<void> {
    const wait = await lockedFor(db, codeCount(userId));
    if (wait) throw tooMany(wait, `Too many wrong codes. Try again in ${plural(Math.ceil(wait / 60), 'minute')}. If this was not you, change your password.`);
  }

  /** An app code once, or a recovery code once. A wrong one is counted. */
  async function secondFactor(u: UserRow, typed: string): Promise<boolean> {
    const right = await matches(u, typed);
    if (!right) await countFailure(db, codeCount(u.id));
    return right;
  }
  async function matches(u: UserRow, typed: string): Promise<boolean> {
    if (!u.totp_enabled_at || !u.totp_secret) return false;
    const secret = unseal(cfg.secret, 'totp', u.totp_secret);
    const step = secret ? matchTotp(secret, typed) : null;
    if (step !== null) {
      return (await db.run(sql`update users set totp_last_step = ${step} where id = ${u.id} and coalesce(totp_last_step, 0) < ${step}`)) === 1;
    }
    const code = cleanCode(typed);
    if (code.length !== 10) return false;
    const hash = hashToken(code);
    return (await db.run(sql`update users set recovery_codes = array_remove(recovery_codes, ${hash}) where id = ${u.id} and ${hash} = any(recovery_codes)`)) === 1;
  }

  app.post('/auth/logout', { config: { gate: 'account' } }, async (req, reply) => {
    await endSession(db, cfg, reply, who(req).sessionId);
    return { done: true };
  });

  // --- passwords -----------------------------------------------------------

  app.post('/auth/password', { config: { gate: 'account', limit: 'password' }, schema: { body: Type.Object({ current: Password, password: Password }) } }, async (req) => {
    const c = who(req);
    await confirmPassword(db, c.user.id, req.body.current, 'current');
    checkPassword(req.body.password, c.user, Boolean(c.user.platformRole) || (c.member !== null && c.member.role !== 'student'));
    await db.run(sql`update users set password_hash = ${await hashPassword(req.body.password)}, password_changed_at = now(), updated_at = now() where id = ${c.user.id}`);
    const others = await endOtherSessions(db, c.user.id, c.sessionId);
    await audit(db, req, { action: 'account.password', instituteId: c.member?.institute_id, memberId: c.member?.id });
    return { signedOut: others };
  });

  app.post('/auth/forgot', { config: door, schema: { body: Type.Object({ login: Text(254, 1) }) } }, async (req) => {
    const key = cleanLogin(req.body.login);
    if (!key) throw invalid('Enter your email address or your ten digit mobile number.', 'login');
    limiter.enforce(`forgot:${'email' in key ? key.email : key.phone}`, [{ max: 3, per: 900 }, { max: 6, per: 86_400 }]);
    if (mail.on || !cfg.production) {
      // Not awaited: how long it takes must not say whether the account exists.
      void (async () => {
        const u = await db.one<UserRow>('email' in key ? sql`select * from users where email = ${key.email}` : sql`select * from users where phone = ${key.phone}`);
        if (!u?.email || u.disabled_at) return;
        const token = await issueLink(db, u.id, 'reset', 30);
        await mail.send(
          u.email,
          'Reset your NERV password',
          `Hello${u.name ? ` ${u.name}` : ''},\n\nOpen this link within 30 minutes to choose a new password:\n${cfg.publicUrl}/reset#${token}\n\nIf you did not ask for this, ignore this email. Your password has not changed.`,
        );
      })().catch((err: Error) => s.log.error({ err }, 'reset email failed'));
    }
    // The same answer for everyone.
    return { byEmail: mail.on };
  });

  app.post('/auth/reset/check', { config: door, schema: { body: Type.Object({ token: Text(100, 20) }) } }, async (req) => {
    const u = await readLink(db, req.body.token, 'reset');
    return { name: u.name, staff: u.staff };
  });

  app.post('/auth/reset', { config: door, schema: { body: Type.Object({ token: Text(100, 20), password: Password }) } }, async (req, reply) => {
    const u = await readLink(db, req.body.token, 'reset');
    checkPassword(req.body.password, u, u.staff);
    const hash = await hashPassword(req.body.password);
    if (!(await spendLink(db, u.token_id))) throw conflict('That link was already used. Ask for a new one.');
    await db.run(sql`update users set password_hash = ${hash}, password_changed_at = now(), updated_at = now() where id = ${u.id}`);
    await endOtherSessions(db, u.id, null);
    const known = knownBrowser(cfg, req, u.id);
    const counts = [u.email, u.phone, known && `${u.id} ${known}`];
    await clearFailures(db, counts);
    for (const c of counts) if (c) limiter.forget(`login:${c}`);
    const m = await db.one<{ id: string; institute_id: string }>(sql`select id, institute_id from members where user_id = ${u.id} and status <> 'left'`);
    await audit(db, req, { action: 'account.reset', actor: u, instituteId: m?.institute_id, memberId: m?.id });
    // A second factor still has to be shown.
    if (u.totp_enabled_at) return { next: 'login' as const };
    await startSession(db, cfg, req, reply, u.id);
    return { next: 'home' as const };
  });

  // --- second factor ---------------------------------------------------------

  app.post('/auth/totp/start', { config: { gate: 'account', limit: 'password' }, schema: { body: Type.Object({ password: Password }) } }, async (req) => {
    const c = who(req);
    await confirmPassword(db, c.user.id, req.body.password);
    if (c.user.hasTotp) throw conflict('An authenticator app is already set up.');
    const secret = newTotpSecret();
    await db.run(sql`update users set totp_secret = ${seal(cfg.secret, 'totp', secret)}, totp_last_step = null where id = ${c.user.id} and totp_enabled_at is null`);
    return { secret, uri: totpUri(secret, c.user.email ?? c.user.phone ?? c.user.name) };
  });

  app.post('/auth/totp/confirm', { config: { gate: 'account', limit: 'password' }, schema: { body: Type.Object({ code: Text(10, 6) }) } }, async (req) => {
    const c = who(req);
    const u = await userRow(c.user.id);
    if (u.totp_enabled_at) throw conflict('An authenticator app is already set up.');
    const secret = u.totp_secret ? unseal(cfg.secret, 'totp', u.totp_secret) : null;
    const step = secret ? matchTotp(secret, req.body.code) : null;
    if (step === null) throw invalid('That code is not right. Use the newest one in your app.', 'code');
    const codes = Array.from({ length: 10 }, () => newCode(10));
    await db.run(sql`update users set totp_enabled_at = now(), totp_last_step = ${step}, recovery_codes = ${codes.map(hashToken)}::text[] where id = ${u.id}`);
    await db.run(sql`update auth_sessions set mfa_at = now() where id = ${c.sessionId}`);
    await endOtherSessions(db, u.id, c.sessionId);
    await audit(db, req, { action: 'account.totp_on', instituteId: c.member?.institute_id, memberId: c.member?.id });
    return { recoveryCodes: codes.map((x) => showCode(x)) };
  });

  app.post('/auth/totp/off', { config: { gate: 'account', limit: 'password' }, schema: { body: Type.Object({ password: Password, code: Text(20, 6) }) } }, async (req) => {
    const c = who(req);
    if (c.user.platformRole && cfg.adminMfa) throw forbidden('Administrators must keep an authenticator app.');
    await confirmPassword(db, c.user.id, req.body.password);
    await codesLeft(c.user.id);
    if (!(await secondFactor(await userRow(c.user.id), req.body.code))) throw invalid('That code is not right.', 'code');
    await db.run(sql`update users set totp_enabled_at = null, totp_secret = null, totp_last_step = null, recovery_codes = '{}' where id = ${c.user.id}`);
    await audit(db, req, { action: 'account.totp_off', instituteId: c.member?.institute_id, memberId: c.member?.id });
    return { done: true };
  });

  // --- signed-in browsers ------------------------------------------------------

  app.get('/auth/sessions', { config: { gate: 'account' } }, async (req): Promise<V.SessionsView> => {
    const c = who(req);
    const rows = await db.many<{ id: string; user_agent: string; created_at: string; last_seen_at: string }>(sql`
      select id, user_agent, created_at, last_seen_at from auth_sessions
       where user_id = ${c.user.id} and expires_at > now() order by last_seen_at desc limit 50`);
    return { sessions: rows.map((r) => ({ id: r.id, what: describeAgent(r.user_agent), since: r.created_at, lastSeenAt: r.last_seen_at, current: r.id === c.sessionId })) };
  });

  app.delete('/auth/sessions/:id', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req) => {
    const c = who(req);
    if (!(await db.run(sql`delete from auth_sessions where id = ${req.params.id} and user_id = ${c.user.id}`))) throw notFound('That sign-in');
    return { done: true };
  });

  app.post('/auth/sessions/end-others', { config: { gate: 'account' } }, async (req) => {
    const c = who(req);
    return { signedOut: await endOtherSessions(db, c.user.id, c.sessionId) };
  });
}

/**
 * Asked again before anything that could take an account away from its owner.
 * Wrong ones count, or a browser left open would be a place to guess.
 */
export async function confirmPassword(db: Db, userId: string, password: string, field = 'password'): Promise<void> {
  const count = `confirm ${userId}`;
  const wait = await lockedFor(db, count);
  if (wait) throw tooMany(wait, `Too many wrong passwords. Try again in ${plural(Math.ceil(wait / 60), 'minute')}.`);
  const u = await db.one<{ password_hash: string | null }>(sql`select password_hash from users where id = ${userId}`);
  if (!u?.password_hash || !(await verifyPassword(password, u.password_hash)).ok) {
    await countFailure(db, count);
    throw invalid('That is not your current password.', field);
  }
  await clearFailures(db, [count]);
}
