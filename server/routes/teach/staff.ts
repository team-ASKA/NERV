/** An institute's teachers and owners. Only an owner, or an administrator, changes them. */

import { Type } from 'typebox';
import { audit, ownsSignIn, scopeOf, stillHere, who, type Member } from '../../access.js';
import { issueLink } from '../../auth/accounts.js';
import { sql, type Db } from '../../db/index.js';
import { conflict, invalid, notFound } from '../../errors.js';
import { cleanEmail, cleanPhone, line } from '../../lib/contact.js';
import { addPeople, makeInvite, setContact, setStatus } from '../../people/roster.js';
import type { App, Services } from '../../services.js';
import { IdParams, InstituteQuery, Maybe, Text, Uuid } from '../schemas.js';
import { setBatches } from './batches.js';
import type * as V from '../../../shared/views.js';

const RESET_HOURS = 24;
const Batches = Type.Union([Type.Array(Uuid, { maxItems: 100, uniqueItems: true }), Type.Null()]);

export function staffRoutes(app: App, s: Services): void {
  const { db } = s;
  const owner = { gate: 'owner', limit: 'staffWrite' } as const;

  app.get('/teach/staff', { config: { gate: 'owner', limit: 'staffRead' }, schema: { querystring: InstituteQuery } }, async (req): Promise<{ staff: V.StaffLine[] }> => {
    const scope = await scopeOf(db, req);
    const rows = await db.many<Member & { batches: string[]; last_login_at: string | null; totp: boolean; link_until: string | null }>(sql`
      select m.*, coalesce(array(select bs.batch_id::text from batch_staff bs where bs.member_id = m.id), '{}') as batches, u.last_login_at, u.totp_enabled_at is not null as totp,
             (select max(v.expires_at) from invites v where v.member_id = m.id and v.redeemed_at is null and v.revoked_at is null and v.expires_at > now()) as link_until
        from members m left join users u on u.id = m.user_id and m.status <> 'left'
       where m.institute_id = ${scope.instituteId} and m.role <> 'student' order by m.status = 'left', m.role <> 'owner', lower(m.name)`);
    return {
      staff: rows.map((m) => ({
        id: m.id, name: m.name, email: m.email, phone: m.phone, role: m.role as 'owner' | 'teacher', status: m.status, erased: m.erased_at !== null, batchIds: m.role === 'owner' || m.all_batches ? null : m.batches,
        lastSignInAt: m.last_login_at, secondFactor: m.totp, linkUntil: m.link_until, you: m.user_id === who(req).user.id,
      })),
    };
  });

  app.post('/teach/staff', {
    config: owner,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({ name: Text(120, 1), email: Maybe(Text(254)), phone: Maybe(Text(40)), role: Type.Union([Type.Literal('teacher'), Type.Literal('owner')]), batchIds: Batches }),
    },
  }, async (req, reply): Promise<V.NewPerson> => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    const added = await db.tx(async (t) => {
      const r = await addPeople(t, [{ name: b.name, email: b.email, phone: b.phone }], { instituteId: scope.instituteId, role: b.role, batchId: null, createdBy: who(req).user.id, invite: true });
      if (r.skipped[0]) throw invalid(`${r.skipped[0].reason}.`, /mobile/.test(r.skipped[0].reason) ? 'phone' : /email/.test(r.skipped[0].reason) ? 'email' : 'name');
      const m = r.added[0]!;
      if (b.role === 'teacher') await setBatches(t, m.id, scope.instituteId, b.batchIds);
      await audit(t, req, { action: 'staff.added', instituteId: scope.instituteId, memberId: m.id, detail: { role: b.role } });
      return m;
    });
    reply.status(201);
    return { id: added.id, name: added.name, phone: added.phone, email: added.email, joinCode: added.code! };
  });

  /** Locked: whoever asks is about to change it. */
  const find = async (t: Db, instituteId: string, id: string): Promise<Member> => {
    const m = await t.one<Member>(sql`select * from members where id = ${id} and institute_id = ${instituteId} and role <> 'student' for update`);
    if (!m) throw notFound('That person');
    return m;
  };

  app.patch('/teach/staff/:id', {
    config: owner,
    schema: { params: IdParams, querystring: InstituteQuery, body: Type.Object({ name: Maybe(Text(120, 1)), email: Maybe(Text(254)), phone: Maybe(Text(40)), batchIds: Maybe(Batches) }) },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    await db.tx(async (t) => {
      const m = await find(t, scope.instituteId, req.params.id);
      stillHere(m);
      const email = b.email === undefined ? m.email : b.email.trim() ? cleanEmail(b.email) : null;
      if (b.email?.trim() && !email) throw invalid('That email address does not look right.', 'email');
      const phone = b.phone === undefined ? m.phone : b.phone.trim() ? cleanPhone(b.phone) : null;
      if (b.phone?.trim() && !phone) throw invalid('Enter a ten digit mobile number.', 'phone');
      const name = b.name === undefined ? m.name : line(b.name, 120);
      if (!name) throw invalid('Enter a name.', 'name');
      await setContact(t, m, email, phone);
      await t.run(sql`update members set name = ${name}, updated_at = now() where id = ${m.id}`);
      if (m.user_id) await t.run(sql`update users set name = ${name}, updated_at = now() where id = ${m.user_id}`);
      if (b.batchIds !== undefined && m.role === 'teacher') await setBatches(t, m.id, scope.instituteId, b.batchIds);
      await audit(t, req, { action: 'staff.edited', instituteId: scope.instituteId, memberId: m.id, detail: { fields: (['name', 'email', 'phone', 'batchIds'] as const).filter((k) => b[k] !== undefined) } });
    });
    return { saved: true };
  });

  const Action = Type.Union((['pause', 'resume', 'leave', 'restore', 'invite', 'reset-password', 'sign-out'] as const).map((a) => Type.Literal(a)));

  app.post('/teach/staff/:id/:action', { config: owner, schema: { params: Type.Object({ id: Uuid, action: Action }), querystring: InstituteQuery } }, async (req): Promise<V.ActionResult> => {
    const scope = await scopeOf(db, req);
    const action = req.params.action as 'pause' | 'resume' | 'leave' | 'restore' | 'invite' | 'reset-password' | 'sign-out';
    return db.tx(async (t) => {
      const m = await find(t, scope.instituteId, req.params.id);
      if (action !== 'restore') stillHere(m);
      const note = () => audit(t, req, { action: `staff.${action}`, instituteId: scope.instituteId, memberId: m.id });
      if (action === 'pause' || action === 'leave') {
        if (m.user_id === who(req).user.id) throw conflict('You cannot remove your own access. Ask another owner.');
        if (m.role === 'owner' && m.status === 'active') {
          // One at a time, or two owners could remove each other.
          await t.one(sql`select 1 as ok from institutes where id = ${scope.instituteId} for update`);
          const others = await t.one(sql`select 1 as ok from members where institute_id = ${scope.instituteId} and role = 'owner' and status = 'active' and id <> ${m.id} limit 1`);
          if (!others) throw conflict('This is the only owner. Add another owner first.');
        }
        await setStatus(t, m, action === 'pause' ? 'paused' : 'left');
      } else if (action === 'resume' || action === 'restore') {
        if (m.status !== (action === 'resume' ? 'paused' : 'left')) throw conflict('That does not apply to this person now. Reload the page.');
        await setStatus(t, m, 'active');
      } else if (action === 'invite') {
        if (m.status !== 'invited') throw conflict('They have already joined. Send a password reset link instead.');
        const joinCode = await makeInvite(t, m.id, who(req).user.id);
        await note();
        return { saved: true, joinCode };
      } else if (action === 'reset-password') {
        if (!m.user_id) throw conflict('They have not joined yet. Send a join link instead.');
        await ownsSignIn(t, m);
        const resetToken = await issueLink(t, m.user_id, 'reset', RESET_HOURS * 60, who(req).user.id);
        await note();
        return { saved: true, resetToken, hours: RESET_HOURS };
      } else if (m.user_id) await t.run(sql`delete from auth_sessions where user_id = ${m.user_id}`);
      await note();
      return { saved: true };
    });
  });
}
