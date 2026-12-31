/** The caller's own account: who they are, consent, their data, leaving. */

import { Type } from 'typebox';
import { audit, consentOf, learnerBlock, who, type Caller } from '../access.js';
import { sql } from '../db/index.js';
import { conflict, forbidden, invalid } from '../errors.js';
import { cleanEmail, cleanPhone, line } from '../lib/contact.js';
import { courseWeek } from '../../shared/learning.js';
import { CONSENT_VERSION } from '../../shared/legal.js';
import type { App, Services } from '../services.js';
import { FORMER, eraseUser, exportUser } from '../learning/privacy.js';
import { clearCookies } from '../auth/sessions.js';
import { confirmPassword } from './auth.js';
import { Maybe, Password, Text } from './schemas.js';
import type * as V from '../../shared/views.js';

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
