/** The caller's own account: who they are, consent, devices, their data, leaving. */

import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { Type } from 'typebox';
import { audit, consentOf, learnerBlock, who, type Caller } from '../access.js';
import { json, sql } from '../db/index.js';
import { conflict, forbidden, invalid } from '../errors.js';
import { cleanEmail, cleanPhone, line } from '../lib/contact.js';
import { later } from '../lib/time.js';
import { courseWeek } from '../../shared/learning.js';
import { CONSENT_VERSION } from '../../shared/legal.js';
import type { App, Services } from '../services.js';
import { FORMER, eraseUser, exportUser } from '../learning/privacy.js';
import { clearCookies, knownBrowser } from '../auth/sessions.js';
import { confirmPassword } from './auth.js';
import { Maybe, Password, Text } from './schemas.js';
import type * as V from '../../shared/views.js';

/** How long a browser's proof of its key is good for. It renews itself. */
const DEVICE_MS = 30 * 60_000;
const CHALLENGE_MS = 2 * 60_000;
/** Safari clears a site it has not been to for seven days. */
const FORGET_MS = 6 * 24 * 3_600_000;

export const courseIdOf = (c: Caller): string | null => c.member?.course ?? c.batch?.course ?? null;

export function accountRoutes(app: App, s: Services): void {
  const { db, cfg, mail } = s;

  /** Who is signed in, or nobody. The screens follow this; the server enforces it. */
  app.get('/me', { config: { gate: 'public', limit: 'me' } }, async (req): Promise<V.MeView> => {
    const c = req.caller;
    const site = { resetByEmail: mail.on, support: cfg.supportContact };
    if (!c) return { me: null, site };
    const m = c.member;
    return {
      site,
      me: {
        id: c.user.id,
        name: m?.name || c.user.name,
        email: c.user.email,
        phone: c.user.phone,
        platformRole: c.user.platformRole,
        platformAdmin: c.user.platformRole === 'admin',
        hasTotp: c.user.hasTotp,
        // What is missing before the administrator pages open.
        mfaNeeded: c.user.platformRole && cfg.adminMfa ? (!c.user.hasTotp ? 'setup' : !c.mfa ? 'code' : null) : null,
        role: m?.role ?? null,
        memberStatus: m?.status ?? null,
        institute: c.institute ? { id: c.institute.id, name: c.institute.name } : null,
        batch: c.batch ? { id: c.batch.id, name: c.batch.name, startsOn: c.batch.starts_on, endsOn: c.batch.ends_on } : null,
        week: courseWeek(c.batch?.starts_on, Date.now() + 5.5 * 3_600_000),
        course: courseIdOf(c),
        consentStatus: m?.role === 'student' ? consentOf(m) : null,
        consentAgain: m?.role === 'student' && m.consent_version !== null && m.consent_version !== CONSENT_VERSION,
        needsDevice: m?.role === 'student',
        deviceFor: c.deviceFor,
        block: learnerBlock(c),
      },
    };
  });

  app.patch('/me', {
    config: { gate: 'account' },
    schema: { body: Type.Object({ name: Maybe(Text(120)), email: Maybe(Text(254)), phone: Maybe(Text(30)), password: Maybe(Password) }) },
  }, async (req) => {
    const c = who(req);
    const b = req.body;
    const name = b.name === undefined ? c.user.name : line(b.name, 120);
    if (b.name !== undefined && name.length < 2) throw invalid('Enter your name.', 'name');
    let { email, phone } = c.user;
    if (b.email !== undefined) {
      email = b.email.trim() ? cleanEmail(b.email) : null;
      if (b.email.trim() && !email) throw invalid('That email address does not look right.', 'email');
    }
    if (b.phone !== undefined) {
      phone = b.phone.trim() ? cleanPhone(b.phone) : null;
      if (b.phone.trim() && !phone) throw invalid('Enter a ten digit mobile number.', 'phone');
    }
    if (!email && !phone) throw invalid('Keep at least one way to sign in.', 'email');
    if (email !== c.user.email || phone !== c.user.phone) {
      // Changing how someone signs in needs the password, not just an open browser.
      if (!b.password) throw invalid('Enter your password to change how you sign in.', 'password');
      await confirmPassword(db, c.user.id, b.password);
    }
    await db.tx(async (t) => {
      await t.run(sql`update users set name = ${name}, email = ${email}, phone = ${phone}, updated_at = now() where id = ${c.user.id}`);
      if (c.member) await t.run(sql`update members set name = ${name || c.member.name}, email = ${email}, phone = ${phone}, updated_at = now() where id = ${c.member.id}`);
      await audit(t, req, { action: 'account.update', instituteId: c.member?.institute_id, memberId: c.member?.id });
    });
    return { saved: true };
  });

  // --- consent -------------------------------------------------------------------

  app.post('/consent', {
    config: { gate: 'account' },
    schema: { body: Type.Object({ agreed: Type.Literal(true), adult: Type.Boolean(), guardianName: Maybe(Text(120)), guardianContact: Maybe(Text(120)) }) },
  }, async (req) => {
    const c = who(req);
    const m = c.member;
    if (!m || m.role !== 'student') throw forbidden('Join your institute first.');
    const given = consentOf(m);
    if (given === 'self' || given === 'guardian_confirmed') return { status: given };
    const b = req.body;
    const name = line(b.guardianName, 120);
    const contact = line(b.guardianContact, 120);
    if (!b.adult && (name.length < 2 || contact.length < 6)) throw invalid('Enter your guardian’s name and phone number or email.', 'guardianName');
    // Having once said "under 18", a student cannot switch to "adult" to skip the form.
    if (b.adult && (m.consent_status === 'guardian_pending' || m.consent_status === 'guardian_confirmed')) throw conflict('You told us you are under 18. Ask your teacher if that is wrong.');
    const status = b.adult ? 'self' : 'guardian_pending';
    await db.tx(async (t) => {
      await t.run(sql`update members set consent_status = ${status}, consent_version = ${CONSENT_VERSION}, consent_at = now(),
        consent_by = ${b.adult ? c.user.id : null}, guardian_name = ${b.adult ? null : name}, guardian_contact = ${b.adult ? null : contact}, updated_at = now()
        where id = ${m.id}`);
      await audit(t, req, { action: `consent.${status}`, instituteId: m.institute_id, memberId: m.id, detail: { version: CONSENT_VERSION } });
    });
    return { status };
  });

  // --- devices --------------------------------------------------------------------
  // A browser cannot reveal a serial number, so a device is a private key it
  // made and will not export. It signs a one-time value to prove it is still
  // the same browser. A shared password alone does not work elsewhere.

  app.get('/devices', { config: { gate: 'account' } }, async (req): Promise<{ devices: Array<V.DeviceView & { current: boolean }> }> => {
    const c = who(req);
    const rows = await db.many<{ id: string; label: string; status: V.DeviceStatus; last_seen_at: string | null; created_at: string }>(
      sql`select id, label, status, last_seen_at, created_at from devices where user_id = ${c.user.id} order by created_at`,
    );
    return { devices: rows.map((d) => ({ id: d.id, label: d.label, status: d.status, lastSeenAt: d.last_seen_at, createdAt: d.created_at, current: d.id === c.deviceId })) };
  });

  app.post('/devices/challenge', { config: { gate: 'account', limit: 'device' } }, async (req) => {
    const challenge = randomBytes(32).toString('base64url');
    await db.run(sql`update auth_sessions set challenge = ${challenge}, challenge_expires = ${later(CHALLENGE_MS)} where id = ${who(req).sessionId}`);
    return { challenge };
  });

  const Coordinate = Type.String({ pattern: '^[A-Za-z0-9_-]{43}$' });
  app.post('/devices/connect', {
    config: { gate: 'account', limit: 'device' },
    schema: {
      body: Type.Object({
        challenge: Text(100, 40),
        signature: Text(200, 40),
        publicKey: Type.Object({ kty: Type.Literal('EC'), crv: Type.Literal('P-256'), x: Coordinate, y: Coordinate }),
        label: Maybe(Text(200)),
      }),
    },
  }, async (req) => {
    const c = who(req);
    if (c.member?.role !== 'student') return { status: 'not_needed' };
    const { x, y } = req.body.publicKey;
    const jwk = { kty: 'EC', crv: 'P-256', x, y };
    // Used up whether or not the signature is good.
    const mine = await db.run(sql`update auth_sessions set challenge = null where id = ${c.sessionId} and challenge = ${req.body.challenge} and challenge_expires > now()`);
    let good = false;
    try {
      good = verify('sha256', Buffer.from(req.body.challenge), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(req.body.signature, 'base64url'));
    } catch {
      /* not a point on the curve */
    }
    if (!mine || !good) throw forbidden('This device could not prove its identity. Reload the page and try again.');

    // RFC 7638 thumbprint: the device's identity.
    const keyId = createHash('sha256').update(JSON.stringify({ crv: 'P-256', kty: 'EC', x, y })).digest('base64url');
    const label = line(req.body.label, 60).replace(/[^\w .,()/-]/g, '') || 'Unknown device';
    const browser = knownBrowser(cfg, req, c.user.id);
    return db.tx(async (t) => {
      // One at a time per person, so two phones cannot both take the last place.
      await t.one(sql`select id from users where id = ${c.user.id} for update`);
      const all = await t.many<{ id: string; key_id: string; status: string; browser: string | null; idle: boolean }>(sql`
        select id, key_id, status, browser, coalesce(last_seen_at, created_at) < ${later(-FORGET_MS)} as idle from devices where user_id = ${c.user.id}`);
      let d = all.find((r) => r.key_id === keyId) ?? null;
      // The same browser with a new key: its storage was cleared, its cookie was not. A cookie can be copied, so a
      // device in use is never taken over this way.
      const same = d || !browser ? null : all.find((r) => r.browser === browser && (r.status === 'pending' || (r.status === 'active' && r.idle)));
      if (same) {
        await t.run(sql`update devices set key_id = ${keyId}, public_key = ${json(jwk)}, label = ${label}, updated_at = now() where id = ${same.id}`);
        if (same.status === 'active') await audit(t, req, { action: 'device.renewed', instituteId: c.member!.institute_id, memberId: c.member!.id, detail: { label } });
        d = same;
      }
      if (!d) {
        if (all.filter((r) => r.status === 'pending').length >= 3) throw conflict('Several devices are already waiting. Ask your teacher to approve one.');
        const status = all.filter((r) => r.status === 'active').length < (c.institute?.max_devices ?? 1) ? 'active' : 'pending';
        d = await t.one<(typeof all)[number]>(sql`
          insert into devices (user_id, key_id, public_key, label, status, browser, last_seen_at) values (${c.user.id}, ${keyId}, ${json(jwk)}, ${label}, ${status}, ${browser}, now())
          returning id, key_id, status, browser, false as idle`);
        await audit(t, req, { action: status === 'active' ? 'device.registered' : 'device.waiting', instituteId: c.member!.institute_id, memberId: c.member!.id, detail: { label } });
      }
      if (d!.status !== 'active') return { status: d!.status };
      await t.run(sql`update devices set last_seen_at = now(), browser = coalesce(${browser}::text, browser) where id = ${d!.id}`);
      await t.run(sql`update auth_sessions set device_id = ${d!.id}, device_ok_until = ${later(DEVICE_MS)} where id = ${c.sessionId}`);
      return { status: 'active', renewInSeconds: Math.floor((DEVICE_MS * 0.8) / 1000) };
    });
  });

  // --- one's own data -----------------------------------------------------------------

  app.get('/me/export', { config: { gate: 'account', limit: 'export' } }, async (req, reply) => {
    const c = who(req);
    reply.header('content-disposition', 'attachment; filename="my-nerv-data.json"');
    return exportUser(db, c.user.id);
  });

  app.delete('/me', { config: { gate: 'account', limit: 'password' }, schema: { body: Type.Object({ password: Password }) } }, async (req, reply) => {
    const c = who(req);
    await confirmPassword(db, c.user.id, req.body.password);
    if (c.user.platformRole === 'admin') {
      const others = await db.one(sql`select 1 as ok from users where platform_role = 'admin' and id <> ${c.user.id} and disabled_at is null limit 1`);
      if (!others) throw conflict('You are the only administrator. Make another one first.');
    }
    const m = c.member;
    if (m?.role === 'owner' && m.status === 'active') {
      const others = await db.one(sql`select 1 as ok from members where institute_id = ${m.institute_id} and role = 'owner' and status = 'active' and id <> ${m.id} limit 1`);
      if (!others) throw conflict(`You are the only owner of ${c.institute!.name}. Add another owner under Staff first.`);
    }
    await eraseUser(db, c.user.id);
    await audit(db, req, { action: 'account.deleted', instituteId: c.member?.institute_id, memberId: c.member?.id, actor: { id: c.user.id, name: FORMER } });
    clearCookies(cfg, reply, { known: true });
    return { deleted: true };
  });
}
