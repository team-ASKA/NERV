/** The roster: adding people, places in use, join links, and moving someone between states. */

import { notErased, ownsSignIn, type Member, type MemberStatus } from '../access.js';
import { hashToken, newCode } from '../auth/tokens.js';
import { isUniqueViolation, sql, type Db } from '../db/index.js';
import { conflict, invalid, notFound } from '../errors.js';
import { eraseUser } from '../learning/privacy.js';
import { cleanEmail, cleanPhone, line } from '../lib/contact.js';
import { INVITE_LENGTH } from '../routes/join.js';
import { courseById } from '../../shared/syllabus.js';

const INVITE_DAYS = 21;

export interface PersonInput {
  name?: string;
  email?: string;
  phone?: string;
  rollNo?: string;
  course?: string;
  guardianName?: string;
  guardianContact?: string;
}

export interface CleanPerson {
  name: string;
  email: string | null;
  phone: string | null;
  rollNo: string;
  course: string | null;
  guardianName: string | null;
  guardianContact: string | null;
}

/** Tidies one row, or says what is wrong with it. */
export function cleanPerson(p: PersonInput): { ok: CleanPerson } | { problem: string } {
  const name = line(p.name, 120);
  if (name.length < 2) return { problem: 'No name' };
  const email = p.email?.trim() ? cleanEmail(p.email) : null;
  if (p.email?.trim() && !email) return { problem: 'The email address does not look right' };
  const phone = p.phone?.trim() ? cleanPhone(p.phone) : null;
  if (p.phone?.trim() && !phone) return { problem: 'The mobile number does not look right' };
  const course = p.course?.trim() ? courseById(p.course.trim())?.id : null;
  if (course === undefined) return { problem: 'That course is not on the list' };
  return {
    ok: {
      name, email, phone, course,
      rollNo: line(p.rollNo, 40),
      guardianName: line(p.guardianName, 120) || null,
      guardianContact: line(p.guardianContact, 120) || null,
    },
  };
}

/** Invited, active and paused students each hold a place. */
export async function seats(db: Db, instituteId: string, lock = false): Promise<{ limit: number; used: number }> {
  const i = await db.one<{ seat_limit: number }>(sql`select seat_limit from institutes where id = ${instituteId} ${lock ? sql`for update` : sql``}`);
  if (!i) throw notFound('That institute');
  const n = await db.one<{ n: number }>(sql`select count(*)::int as n from members where institute_id = ${instituteId} and role = 'student' and status in ('invited','active','paused')`);
  return { limit: i.seat_limit, used: n!.n };
}

/** Locks the institute, so two people cannot take the last place. */
export async function takeSeats(t: Db, instituteId: string, wanted: number): Promise<void> {
  const s = await seats(t, instituteId, true);
  if (s.used + wanted > s.limit) {
    const free = Math.max(0, s.limit - s.used);
    throw conflict(free ? `You have ${free} ${free === 1 ? 'place' : 'places'} left out of ${s.limit}.` : `All ${s.limit} places are in use. Mark someone as left, or ask us for more places.`);
  }
}

export interface AddResult {
  added: Array<{ id: string; row: number; name: string; phone: string | null; email: string | null; code: string | null }>;
  skipped: Array<{ row: number; name: string; reason: string }>;
}

export interface AddOptions {
  instituteId: string;
  role: Member['role'];
  batchId: string | null;
  createdBy: string | null;
  /** Make a join link for each person. */
  invite: boolean;
  /** Only say what would happen. */
  dryRun?: boolean;
}

export async function addPeople(db: Db, rows: readonly PersonInput[], o: AddOptions): Promise<AddResult> {
  return db.tx(async (t) => {
    const out: AddResult = { added: [], skipped: [] };
    const have = await t.many<{ email: string | null; phone: string | null; roll_no: string }>(sql`
      select email, phone, lower(roll_no) as roll_no from members where institute_id = ${o.instituteId} and status <> 'left'`);
    const seen = new Set(have.flatMap((m) => [m.email && `e:${m.email}`, m.phone && `p:${m.phone}`, m.roll_no && `r:${m.roll_no}`].filter(Boolean) as string[]));
    const good: Array<{ row: number; p: CleanPerson }> = [];
    rows.forEach((raw, i) => {
      const row = i + 1;
      const c = cleanPerson(raw);
      if ('problem' in c) return void out.skipped.push({ row, name: line(raw.name, 120), reason: c.problem });
      const p = c.ok;
      const taken = p.email && seen.has(`e:${p.email}`) ? 'That email is already on your list'
        : p.phone && seen.has(`p:${p.phone}`) ? 'That mobile number is already on your list'
        : p.rollNo && seen.has(`r:${p.rollNo.toLowerCase()}`) ? 'That roll number is already in use'
        : null;
      if (taken) return void out.skipped.push({ row, name: p.name, reason: taken });
      if (p.email) seen.add(`e:${p.email}`);
      if (p.phone) seen.add(`p:${p.phone}`);
      if (p.rollNo) seen.add(`r:${p.rollNo.toLowerCase()}`);
      good.push({ row, p });
    });
    if (o.role === 'student' && good.length) await takeSeats(t, o.instituteId, good.length);
    for (const { row, p } of good) {
      if (o.dryRun) {
        out.added.push({ id: '', row, name: p.name, phone: p.phone, email: p.email, code: null });
        continue;
      }
      const m = await t.one<{ id: string }>(sql`
        insert into members (institute_id, role, status, name, email, phone, roll_no, batch_id, course, guardian_name, guardian_contact)
        values (${o.instituteId}, ${o.role}, 'invited', ${p.name}, ${p.email}, ${p.phone}, ${p.rollNo}, ${o.batchId}, ${p.course}, ${p.guardianName}, ${p.guardianContact})
        returning id`);
      out.added.push({ id: m!.id, row, name: p.name, phone: p.phone, email: p.email, code: o.invite ? await makeInvite(t, m!.id, o.createdBy) : null });
    }
    return out;
  });
}

/** A fresh join code for someone who has not joined. Any earlier one stops working. */
export async function makeInvite(t: Db, memberId: string, createdBy: string | null): Promise<string> {
  await t.run(sql`update invites set revoked_at = now() where member_id = ${memberId} and redeemed_at is null and revoked_at is null`);
  const code = newCode(INVITE_LENGTH);
  await t.run(sql`insert into invites (member_id, code_hash, expires_at, created_by) values (${memberId}, ${hashToken(code)}, now() + make_interval(days => ${INVITE_DAYS}), ${createdBy})`);
  return code;
}

export const revokeInvites = (t: Db, memberId: string): Promise<number> =>
  t.run(sql`update invites set revoked_at = now() where member_id = ${memberId} and redeemed_at is null and revoked_at is null`);

/** Contact details on the roster and, once someone has joined, how they sign in: always the same. */
export async function setContact(t: Db, m: Member, email: string | null, phone: string | null): Promise<void> {
  if (email === m.email && phone === m.phone) return;
  await ownsSignIn(t, m);
  try {
    if (m.user_id) {
      if (!email && !phone) throw invalid('Keep at least one way for them to sign in.', 'phone');
      await t.run(sql`update users set email = ${email}, phone = ${phone}, updated_at = now() where id = ${m.user_id}`);
    }
    await t.run(sql`update members set email = ${email}, phone = ${phone}, updated_at = now() where id = ${m.id}`);
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Another person already uses that email or mobile number.');
    throw err;
  }
}

/** Every allowed change of state, in one place. */
export async function setStatus(t: Db, m: Member, to: Exclude<MemberStatus, 'requested'>): Promise<void> {
  if (m.status === to) return;
  const student = m.role === 'student';
  switch (to) {
    case 'paused':
      if (m.status !== 'active') throw conflict('Only someone who has joined can be paused.');
      await t.run(sql`update members set status = 'paused', updated_at = now() where id = ${m.id}`);
      return;
    case 'left':
      await revokeInvites(t, m.id);
      await t.run(sql`update members set status = 'left', left_at = now(), updated_at = now(), request = null where id = ${m.id}`);
      return;
    case 'active':
    case 'invited': {
      // Coming back from "left" needs a place again; "paused" kept theirs.
      if (m.status === 'left') {
        notErased(m);
        if (student) await takeSeats(t, m.institute_id, 1);
        const elsewhere = m.user_id ? await t.one(sql`select 1 as ok from members where user_id = ${m.user_id} and status <> 'left'`) : null;
        if (elsewhere) throw conflict('That person now belongs to another institute.');
      }
      try {
        await t.run(sql`update members set status = ${m.user_id ? 'active' : 'invited'}, left_at = null, updated_at = now() where id = ${m.id}`);
      } catch (err) {
        if (isUniqueViolation(err)) throw conflict('Someone on your list now has the same email, mobile or roll number.');
        throw err;
      }
    }
  }
}

/** A class-link request becomes a student. Fills gaps in the roster from what they typed. */
export async function approve(t: Db, m: Member): Promise<void> {
  if (m.status !== 'requested') throw conflict('That person is not waiting to be approved.');
  if (!(m.request as { listed?: boolean } | null)?.listed) await takeSeats(t, m.institute_id, 1);
  const r = m.request ?? {};
  const batch = (r as { batchId?: string }).batchId ?? null;
  const roll = m.roll_no || r.rollNo || '';
  const clash = roll && !m.roll_no
    ? await t.one(sql`select 1 as ok from members where institute_id = ${m.institute_id} and lower(roll_no) = ${roll.toLowerCase()} and status <> 'left' and id <> ${m.id}`)
    : null;
  await t.run(sql`update members set status = 'active', joined_at = coalesce(joined_at, now()), updated_at = now(), request = null,
    roll_no = ${clash ? '' : roll}, batch_id = coalesce(batch_id, (select id from batches where id = ${batch})) where id = ${m.id}`);
  await revokeInvites(t, m.id);
  // The account's own details are what they sign in with.
  const u = await t.one<{ email: string | null; phone: string | null }>(sql`select email, phone from users where id = ${m.user_id}`);
  if (u) await t.run(sql`update members set email = coalesce(${u.email}, email), phone = coalesce(${u.phone}, phone) where id = ${m.id}`).catch((err) => {
    if (isUniqueViolation(err)) throw conflict('Someone else on your list has the same email or mobile number.');
    throw err;
  });
}

/**
 * Not this person. A listed student goes back to being invited; a stranger's
 * request disappears. So does an account that was only made to ask: it would
 * keep a phone number that may well be somebody else's.
 */
export async function reject(t: Db, m: Member): Promise<void> {
  if (m.status !== 'requested') throw conflict('That person is not waiting to be approved.');
  if ((m.request as { listed?: boolean } | null)?.listed) {
    await t.run(sql`update members set status = 'invited', user_id = null, request = null, updated_at = now() where id = ${m.id}`);
  } else await t.run(sql`delete from members where id = ${m.id}`);
  const unused = await t.one<{ id: string }>(sql`
    select u.id from users u where u.id = ${m.user_id} and u.platform_role is null and not exists (select 1 from members x where x.user_id = u.id)`);
  if (unused) await eraseUser(t, unused.id, 'Someone');
}

export const newClassCode = (): string => newCode(8);
