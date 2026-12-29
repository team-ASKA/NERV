/**
 * Getting an account. There is no open registration. A person arrives with
 * either their own link, made for one roster entry, or their class's link,
 * which puts them in a queue for the teacher to approve.
 */

import { Type } from 'typebox';
import { audit, readableDate, type Batch, type Institute, type Member } from '../access.js';
import { checkPassword, createUser } from '../auth/accounts.js';
import { hashPassword } from '../auth/passwords.js';
import { startSession } from '../auth/sessions.js';
import { cleanCode, hashToken } from '../auth/tokens.js';
import { json, sql, type Db } from '../db/index.js';
import { conflict, invalid } from '../errors.js';
import { cleanEmail, cleanPhone, line, maskEmail, maskPhone } from '../lib/contact.js';
import { indiaDate } from '../lib/time.js';
import type { App, Services } from '../services.js';
import { courseById } from '../../shared/syllabus.js';
import { Maybe, Password, Text } from './schemas.js';
import type * as V from '../../shared/views.js';

export const INVITE_LENGTH = 12;
export const CLASS_LENGTH = 8;
const MAX_WAITING = 300;

const Person = {
  name: Maybe(Text(120)),
  email: Maybe(Text(254)),
  phone: Maybe(Text(30)),
  password: Maybe(Password),
};

interface Found {
  invite_id: string;
  expires_at: string;
  m: Member;
  i: Institute;
  b: Batch | null;
}

export function joinRoutes(app: App, s: Services): void {
  const { db, cfg } = s;
  const door = { gate: 'public', limit: 'door' } as const;

  // --- one person's link -------------------------------------------------------

  async function find(t: Db, raw: string, lock = false): Promise<Found> {
    const code = cleanCode(raw);
    const row = code.length === INVITE_LENGTH
      ? await t.one<Found>(sql`
          select v.id as invite_id, v.expires_at, to_jsonb(m) as m, to_jsonb(i) as i, to_jsonb(b) as b
            from invites v join members m on m.id = v.member_id join institutes i on i.id = m.institute_id
            left join batches b on b.id = m.batch_id
           where v.code_hash = ${hashToken(code)} and v.redeemed_at is null and v.revoked_at is null
             and m.status = 'invited' and i.status = 'active' ${lock ? sql`for update of v, m` : sql``}`)
      : null;
    // Unknown, used and cancelled codes all look the same.
    if (!row) throw invalid('That join link does not work any more. Ask your teacher for a new one.', 'code');
    if (Date.parse(row.expires_at) < Date.now()) throw invalid('That join link has expired. Ask your teacher for a new one.', 'code');
    return row;
  }

  app.post('/join/check', { config: door, schema: { body: Type.Object({ code: Text(40, 4) }) } }, async (req): Promise<V.JoinCheck> => {
    const { m, i, b } = await find(db, req.body.code);
    const has = await db.one(sql`select 1 as ok from users where (email is not null and email = ${m.email}) or (phone is not null and phone = ${m.phone})`);
    return {
      institute: i.name, role: m.role, name: m.name,
      batch: b ? { name: b.name, startsOn: b.starts_on } : null,
      email: m.email ? maskEmail(m.email) : null,
      phone: m.phone ? maskPhone(m.phone) : null,
      hasAccount: Boolean(has),
    };
  });

  app.post('/join', { config: door, schema: { body: Type.Object({ code: Text(40, 4), ...Person }) } }, async (req, reply) => {
    const b = req.body;
    const user = req.caller?.user ?? null;
    if (user && req.caller!.member) throw conflict(`You are signed in as ${user.name || user.email || user.phone}, who already belongs to an institute. Sign out first.`);
    const seen = await find(db, b.code);
    const email = contact(b.email, cleanEmail, 'email') ?? seen.m.email;
    const phone = contact(b.phone, cleanPhone, 'phone') ?? seen.m.phone;
    const name = line(b.name, 120) || seen.m.name;
    if (!user) {
      if (!name) throw invalid('Enter your name.', 'name');
      if (!email && !phone) throw invalid('Enter an email address or a mobile number. You will sign in with it.', 'phone');
      if (!b.password) throw invalid('Choose a password.', 'password');
      checkPassword(b.password, { name, email, phone }, seen.m.role !== 'student');
    }
    const passwordHash = user ? '' : await hashPassword(b.password!);
    const joined = await db.tx(async (t) => {
      const { invite_id, m } = await find(t, b.code, true);
      const userId = user?.id ?? (await createUser(t, { name, email, phone, passwordHash }));
      await t.run(sql`update members set user_id = ${userId}, status = 'active', joined_at = now(), updated_at = now(), name = ${name},
        email = ${user ? user.email ?? m.email : email}, phone = ${user ? user.phone ?? m.phone : phone} where id = ${m.id}`);
      await t.run(sql`update invites set redeemed_at = now() where id = ${invite_id}`);
      await audit(t, req, { action: 'member.joined', instituteId: m.institute_id, memberId: m.id, actor: { id: userId, name } });
      return { userId, m };
    });
    if (!user) await startSession(db, cfg, req, reply, joined.userId);
    return { joined: true, role: joined.m.role };
  });

  // --- the class link ------------------------------------------------------------

  async function findClass(t: Db, raw: string): Promise<{ b: Batch; i: Institute }> {
    const code = cleanCode(raw);
    const row = code.length === CLASS_LENGTH
      ? await t.one<{ b: Batch; i: Institute }>(sql`
          select to_jsonb(b) as b, to_jsonb(i) as i from batches b join institutes i on i.id = b.institute_id
           where b.join_code = ${code} and b.join_open and b.archived_at is null and b.ends_on >= ${indiaDate()} and i.status = 'active'`)
      : null;
    if (!row) throw invalid('That class link is closed. Ask your teacher for a new one.', 'code');
    return row;
  }

  app.post('/join/class/check', { config: door, schema: { body: Type.Object({ code: Text(40, 4) }) } }, async (req): Promise<V.ClassCheck> => {
    const { b, i } = await findClass(db, req.body.code);
    return { institute: i.name, batch: b.name, course: courseById(b.course ?? undefined)?.label ?? null, starts: readableDate(b.starts_on) };
  });

  app.post('/join/class', { config: door, schema: { body: Type.Object({ code: Text(40, 4), rollNo: Maybe(Text(40)), ...Person }) } }, async (req, reply) => {
    const x = req.body;
    const user = req.caller?.user ?? null;
    if (user && req.caller!.member) throw conflict(`You are signed in as ${user.name || user.email || user.phone}, who already belongs to an institute. Sign out first.`);
    const { b } = await findClass(db, x.code);
    const email = user ? user.email : contact(x.email, cleanEmail, 'email');
    const phone = user ? user.phone : contact(x.phone, cleanPhone, 'phone');
    const name = line(x.name, 120) || user?.name || '';
    const rollNo = line(x.rollNo, 40);
    if (name.length < 2) throw invalid('Enter your full name.', 'name');
    if (!email && !phone) throw invalid('Enter your mobile number. You will sign in with it.', 'phone');
    if (!user) {
      if (!x.password) throw invalid('Choose a password.', 'password');
      checkPassword(x.password, { name, email, phone }, false);
    }
    // Before the password is hashed, which is the costly part.
    const waiting = await db.one<{ n: number }>(sql`select count(*)::int as n from members where batch_id = ${b.id} and status = 'requested'`);
    if ((waiting?.n ?? 0) >= MAX_WAITING) throw conflict('Too many people are waiting to be approved. Ask your teacher to clear the list.');
    const passwordHash = user ? '' : await hashPassword(x.password!);
    const userId = await db.tx(async (t) => {
      const id = user?.id ?? (await createUser(t, { name, email, phone, passwordHash }));
      // Someone the teacher already listed: keep that entry, and show both side by side for approval.
      const listed = await t.one<{ id: string }>(sql`
        select id from members where institute_id = ${b.institute_id} and role = 'student' and status = 'invited' and user_id is null
           and ((phone is not null and phone = ${phone}) or (email is not null and email = ${email}))
         order by (batch_id = ${b.id}) desc nulls last limit 1 for update`);
      const request = json({ name, email, phone, rollNo, batchId: b.id, listed: Boolean(listed) });
      const member = listed
        ? (await t.run(sql`update members set user_id = ${id}, status = 'requested', request = ${request}, updated_at = now() where id = ${listed.id}`), listed)
        : await t.one<{ id: string }>(sql`
            insert into members (institute_id, user_id, role, status, name, email, phone, batch_id, request)
            values (${b.institute_id}, ${id}, 'student', 'requested', ${name}, ${email}, ${phone}, ${b.id}, ${request}) returning id`);
      await audit(t, req, { action: 'member.requested', instituteId: b.institute_id, memberId: member!.id, actor: { id, name }, detail: { batch: b.name } });
      return id;
    });
    if (!user) await startSession(db, cfg, req, reply, userId);
    return { requested: true };
  });

  function contact(raw: string | undefined, clean: (v: string) => string | null, field: 'email' | 'phone'): string | null {
    if (!raw?.trim()) return null;
    const v = clean(raw);
    if (!v) throw invalid(field === 'email' ? 'That email address does not look right.' : 'Enter a ten digit mobile number.', field);
    return v;
  }
}
