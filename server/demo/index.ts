/**
 * A sample institute to look around in and to show people. Everything in it is
 * invented and says so. The history comes out of the same planning, marking and
 * record code that real interviews use, so every page adds up.
 *
 * Phone numbers start with +91 555, which no mobile network in India uses, and
 * emails end in example.com, so nothing can reach a real person.
 */

import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';
import { join, json, sql, type Db } from '../db/index.js';
import { hashPassword } from '../auth/passwords.js';
import { DAY, indiaDate } from '../lib/time.js';
import { makeServices } from '../services.js';
import { settleAssignments } from '../learning/assignments.js';
import { saveNotice, settleFairPlay } from '../learning/fairplay.js';
import { markId, rebuildLearner } from '../learning/record.js';
import {
  COURSE_WEEKS, TOPICS, buildPlan, courseWeek, percentOf, planRounds, recommendKind, replayMastery, retakePlan, topicById, weakest,
  type BankQuestion, type CourseKind, type MarkEvent, type Mastery, type PlanSlot, type SessionPlan,
} from '../../shared/learning.js';
import { COMPANIES, companyById, type Company } from '../../shared/companies.js';
import { fillIn, type Form } from '../../shared/form.js';
import type { Area, Round } from '../../shared/rounds.js';
import { CONSENT_VERSION } from '../../shared/legal.js';
import { watchLevel, type NoticeKind, type Seen } from '../../shared/watch.js';
import { LOST, SPOKEN, UNSAFE, VAGUE } from './answers.js';
import { SamplePerson } from './moods.js';
import { CLASS_PAPER, writeTests } from './written.js';
import type { CetRow } from '../learning/cet.js';

const NAME = 'Sample Maritime Academy';
const HOUR = 3_600_000;
/** The interviewer has noticed how people come across for so many days. What was said is kept from then on, too. */
const NOTICES = 14;

interface Sketch {
  name: string;
  /** How well they answer at the start, 0 to 1. */
  start: number;
  /** Gained over the whole course. */
  gain: number;
  /** Interviews in a usual week. */
  pace: number;
  /** Days since they last did anything. */
  quiet?: number;
  course: string;
  /** Has an unsafe answer that is still open. */
  unsafe?: string;
  guardian?: 'pending' | 'confirmed';
  parent?: string;
  newPhone?: boolean;
  /** Joined but never began. */
  idle?: boolean;
  /** Their last interview is a full mock with something in it that is worth a question. */
  odd?: boolean;
  /** For showing: whoever signs in first makes their browser the device, and today's interviews are all left. */
  ready?: boolean;
}

const MORNING: Sketch[] = [
  { name: 'Arjun Nair', start: 0.46, gain: 0.34, pace: 6, quiet: 1, course: 'dns', ready: true },
  { name: 'Sneha Reddy', start: 0.62, gain: 0.3, pace: 6.5, quiet: 1, course: 'dns', ready: true },
  { name: 'Mohammed Irfan', start: 0.5, gain: 0.26, pace: 5.5, course: 'btech-marine' },
  { name: 'Priya Das', start: 0.58, gain: 0.24, pace: 6, course: 'bsc-nautical' },
  { name: 'Karthik Subramanian', start: 0.4, gain: 0.3, pace: 5, course: 'btech-marine' },
  { name: 'Gurpreet Singh', start: 0.44, gain: 0.18, pace: 4, course: 'dns', unsafe: 'core.enclosed-space-safety' },
  { name: 'Ananya Iyer', start: 0.66, gain: 0.22, pace: 6, course: 'bsc-nautical' },
  { name: 'Rohan Kulkarni', start: 0.3, gain: 0.06, pace: 4.5, course: 'dns' },
  { name: 'Joseph Fernandes', start: 0.52, gain: 0.2, pace: 4, quiet: 8, course: 'dns' },
  { name: 'Neha Chauhan', start: 0.55, gain: 0.28, pace: 6, course: 'btech-marine' },
  { name: 'Vikram Rathore', start: 0.42, gain: 0.22, pace: 5, course: 'dns', newPhone: true },
  { name: 'Sai Kiran', start: 0.48, gain: 0.3, pace: 5.5, course: 'btech-marine', odd: true },
  { name: 'Fatima Shaikh', start: 0.6, gain: 0.26, pace: 5.5, course: 'bsc-nautical', guardian: 'confirmed', parent: 'Rafiq Shaikh' },
  { name: 'Aditya Verma', start: 0.36, gain: 0.26, pace: 5, course: 'dns' },
];
const EVENING: Sketch[] = [
  { name: 'Lakshmi Prasad', start: 0.5, gain: 0.3, pace: 6, course: 'dns' },
  { name: 'Devansh Gupta', start: 0.44, gain: 0.3, pace: 5, course: 'dns' },
  { name: 'Tenzin Dorjee', start: 0.56, gain: 0.3, pace: 6, course: 'bsc-nautical' },
  { name: 'Kavya Menon', start: 0.52, gain: 0.3, pace: 5, course: 'dns', guardian: 'pending', parent: 'Latha Menon' },
  { name: 'Imran Ansari', start: 0.38, gain: 0.3, pace: 4, course: 'dns', idle: true, ready: true },
  { name: 'Ritika Sharma', start: 0.6, gain: 0.3, pace: 5.5, course: 'btech-marine', unsafe: 'core.fire-on-board' },
];

/** What they wrote about themselves. Every second one has somebody at sea, and one of them a gap. */
const FORMS: Form[] = [
  { town: 'Kollam in Kerala', board: 'CBSE', marks: 'physics 78, chemistry 64, maths 81, English 84', subject: 'physics', weak: 'chemistry', hobby: 'building model boats', sport: 'football', relative: 'my uncle', family: 'My father has a small shop, my mother teaches, and my sister is in Class 9.', proud: 'NCC for three years, with the A certificate', applied: 'Two others. One written test did not go well, and I am waiting for the other.' },
  { town: 'Nashik in Maharashtra', board: 'Maharashtra state board', marks: 'physics 74, chemistry 77, maths 69, English 72', subject: 'chemistry', weak: 'maths', gap: 'I prepared for entrance tests and taught two children.', hobby: 'repairing old bicycles', sport: 'kabaddi', family: 'My parents both work in a school. I am the elder of two.', proud: 'I repaired the pump in our building' },
  { town: 'Vizag in Andhra Pradesh', board: 'CBSE', marks: 'physics 83, chemistry 79, maths 88, English 75', subject: 'maths', weak: 'English', hobby: 'long distance running', sport: 'volleyball', relative: 'my cousin', family: 'My mother is a nurse and my father drives a bus for the state.', proud: 'I ran the city half marathon' },
];

/** The same numbers every time, so two people looking at the sample see the same thing. */
function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The same day, moved into the hours people are up in India, and never in the future. */
function waking(ms: number, now: number): number {
  const midnight = Date.parse(`${indiaDate(ms)}T00:00:00+05:30`);
  const hour = (ms - midnight) / HOUR;
  let t = hour >= 10 && hour <= 21 ? ms : midnight + (10 + hour / 2.4) * HOUR;
  while (t > now) t -= DAY;
  return t;
}
const one = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

export async function removeDemo(db: Db): Promise<boolean> {
  return db.tx(async (t) => {
    const i = await t.one<{ id: string }>(sql`select id from institutes where name = ${NAME}`);
    if (!i) return false;
    await t.run(sql`delete from users where id in (select user_id from members where institute_id = ${i.id} and user_id is not null) and email like '%@example.com' and platform_role is null`);
    await t.run(sql`delete from audit_log where institute_id = ${i.id}`);
    await t.run(sql`delete from institutes where id = ${i.id}`);
    return true;
  });
}

export async function seedDemo(db: Db, cfg: Config, log: FastifyBaseLogger, o: { password?: string; now?: number } = {}): Promise<string> {
  const s = makeServices(cfg, db, log);
  await s.content.seed();
  await s.cet.seed();
  // Only questions that have an invented answer to go with them.
  const bank = (await s.content.bank()).filter((q) => SPOKEN[q.id.split('.').pop()!]);
  const papers = await db.many<CetRow>(sql`select * from cet_questions where status = 'approved' ${cfg.askDrafts ? sql`or status = 'draft'` : sql``} order by id`);
  if (TOPICS.filter((t) => bank.some((q) => q.topicId === t.id)).length < 20) {
    return 'Not enough questions are approved yet to make a believable sample. Approve questions on at least twenty topics first.';
  }
  await removeDemo(db);
  const password = o.password ?? (cfg.production ? `${randomBytes(9).toString('base64url')}-${randomBytes(3).toString('hex')}` : 'sample voyage 2026');
  const hash = await hashPassword(password);
  const now = o.now ?? Date.now();
  const startA = indiaDate(now - 57 * DAY);
  const startB = indiaDate(now - 11 * DAY);

  await db.tx(async (t) => {
    const inst = (await t.one<{ id: string }>(sql`insert into institutes (name, seat_limit, max_devices, daily_sessions, total_sessions, contact_name, contact_phone, contact_email, created_at)
      values (${NAME}, 40, 1, 2, 100, 'Meera Krishnan', '+915550000001', 'owner@example.com', ${new Date(now - 70 * DAY).toISOString()}) returning id`))!.id;
    const batch = async (name: string, starts: string, code: string, open: boolean) =>
      (await t.one<{ id: string }>(sql`insert into batches (institute_id, name, course, starts_on, ends_on, join_code, join_open, created_at)
        values (${inst}, ${name}, 'dns', ${starts}, ${indiaDate(Date.parse(starts) + 90 * DAY)}, ${code}, ${open}, ${new Date(Date.parse(starts) - 5 * DAY).toISOString()}) returning id`))!.id;
    const code = () => randomBytes(8).toString('hex').toUpperCase().replace(/[01]/g, '7').slice(0, 8);
    const a = await batch('November morning', startA, code(), false);
    const b = await batch('December evening', startB, code(), true);

    let phone = 100;
    const person = async (name: string, role: 'owner' | 'teacher' | 'student', email: string, x: { batchId?: string; course?: string; joined?: number; roll?: string; consent?: string; guardian?: string } = {}) => {
      const n = `+9155500${String(phone++).padStart(5, '0')}`;
      const at = new Date(x.joined ?? now - 60 * DAY).toISOString();
      const u = (await t.one<{ id: string }>(sql`insert into users (name, email, phone, password_hash, password_changed_at, last_login_at, created_at) values (${name}, ${email}, ${n}, ${hash}, ${at}, ${at}, ${at}) returning id`))!.id;
      const m = (await t.one<{ id: string }>(sql`insert into members (institute_id, user_id, role, status, name, email, phone, roll_no, batch_id, course, consent_status, consent_version, consent_at, guardian_name, guardian_contact, all_batches, joined_at, created_at)
        values (${inst}, ${u}, ${role}, 'active', ${name}, ${email}, ${n}, ${x.roll ?? ''}, ${x.batchId ?? null}, ${x.course ?? null}, ${x.consent ?? 'needed'}, ${x.consent ? CONSENT_VERSION : null}, ${x.consent ? at : null},
          ${x.guardian ?? null}, ${x.guardian ? '+915550000900' : null}, ${role !== 'teacher'}, ${at}, ${at}) returning id`))!.id;
      return { u, m };
    };
    const owner = await person('Meera Krishnan', 'owner', 'owner@example.com');
    const teacher = await person('Captain D. Rao', 'teacher', 'teacher@example.com');
    await t.run(sql`insert into batch_staff (batch_id, member_id) values (${a}, ${teacher.m}), (${b}, ${teacher.m})`);
    const note = (action: string, by: { id: string; name: string }, at: number, memberId: string | null = null, detail: Record<string, unknown> = {}) =>
      t.run(sql`insert into audit_log (actor_id, actor_name, institute_id, member_id, action, detail, created_at) values (${by.id}, ${by.name}, ${inst}, ${memberId}, ${action}, ${json(detail)}, ${new Date(waking(at, now)).toISOString()})`);
    const O = { id: owner.u, name: 'Meera Krishnan' };
    const T = { id: teacher.u, name: 'Captain D. Rao' };
    await note('batch.created', O, Date.parse(startA) - 5 * DAY, null, { name: 'November morning' });
    await note('students.added', O, Date.parse(startA) - 4 * DAY, null, { count: MORNING.length });
    await note('batch.created', O, Date.parse(startB) - 5 * DAY, null, { name: 'December evening' });
    await note('students.added', T, Date.parse(startB) - 3 * DAY, null, { count: EVENING.length + 2 });

    // What was asked of them.
    const task = async (x: { batchId: string; title: string; note: string; type: string; kind?: string; amount?: number; topicId?: string; paper?: string; company?: string; due: number; made: number; closed?: boolean }) =>
      (await t.one<{ id: string }>(sql`insert into assignments (institute_id, batch_id, title, note, type, kind, amount, topic_id, paper, company, due_on, created_by, created_at, closed_at)
        values (${inst}, ${x.batchId}, ${x.title}, ${x.note}, ${x.type}, ${x.kind ?? null}, ${x.amount ?? null}, ${x.topicId ?? null}, ${x.paper ?? null}, ${x.company ?? null}, ${indiaDate(now + x.due * DAY)}, ${teacher.u}, ${new Date(waking(now + x.made * DAY, now)).toISOString()}, ${x.closed ? new Date(now - 2 * DAY).toISOString() : null}) returning id`))!.id;
    await task({ batchId: a, title: 'Full mock before Monday', note: 'Keep each answer under a minute. I will read every report.', type: 'interview', kind: 'mock', due: 2, made: -3 });
    await task({ batchId: a, title: '10 practice answers on fire on board', note: 'The alarm comes first. Every time.', type: 'practice', amount: 10, topicId: 'core.fire-on-board', due: 4, made: -2 });
    await task({ batchId: a, title: 'Half paper for IMU-CET', note: 'Ninety minutes, no phone, paper and pen beside you. Leave out what you cannot narrow down.', type: 'test', paper: CLASS_PAPER, due: 3, made: -4 });
    await task({ batchId: a, title: 'Full mock', note: '', type: 'interview', kind: 'mock', due: -6, made: -13, closed: true });
    await task({ batchId: b, title: 'Daily drill on buoyancy and floating', note: '', type: 'interview', kind: 'drill', topicId: 'technical.buoyancy-and-floating', due: 1, made: -2 });
    for (const [batchId, title, body, days] of [
      [null, 'No class on Friday', 'The centre is closed for the holiday. Your daily drill on NERV is still on.', -1],
      [a, 'Mock panel with a visiting captain', 'Next Saturday at 10. Wear what you would wear to the real one, and bring your Class 12 mark sheet.', -4],
    ] as const) await t.run(sql`insert into announcements (institute_id, batch_id, title, body, created_by, author_name, created_at) values (${inst}, ${batchId}, ${title}, ${body}, ${teacher.u}, 'Captain D. Rao', ${new Date(waking(now + days * DAY, now)).toISOString()})`);

    let seed = 7;
    const all = [...MORNING.map((p) => ({ p, batchId: a, starts: startA })), ...EVENING.map((p) => ({ p, batchId: b, starts: startB }))];
    for (const [n, { p, batchId, starts }] of all.entries()) {
      const r = dice((seed += 7919));
      const joined = waking(Date.parse(starts) - DAY + r() * 1.5 * DAY, now);
      const email = `${p.name.split(' ')[0]!.toLowerCase()}@example.com`;
      const who = await person(p.name, 'student', email, {
        batchId, joined, roll: `${batchId === a ? 'NOV' : 'DEC'}-${String(n + 1).padStart(2, '0')}`, course: p.course,
        consent: p.guardian === 'pending' ? 'guardian_pending' : p.guardian === 'confirmed' ? 'guardian_confirmed' : 'self', guardian: p.parent,
      });
      await note('member.joined', { id: who.u, name: p.name }, joined, who.m);
      if (!p.ready) await device(t, who.u, 'Chrome on Android', 'active', joined, waking(now - (p.quiet ?? 0) * DAY - 5 * HOUR, now));
      if (p.newPhone) {
        await device(t, who.u, 'Safari on iPhone', 'pending', waking(now - 3 * HOUR, now), waking(now - 3 * HOUR, now));
        await note('device.waiting', { id: who.u, name: p.name }, now - 3 * HOUR, who.m, { label: 'Safari on iPhone' });
      }
      if (p.guardian === 'pending' || p.idle) continue;
      const form = batchId === a || n % 2 ? FORMS[n % FORMS.length]! : null;
      if (form) await t.run(sql`insert into candidate_forms (user_id, data, updated_at) values (${who.u}, ${json(form)}, ${new Date(joined).toISOString()})`);
      await live(t, { p, who, inst, bank, starts, now, r, form, first: n });
      // A dice of their own here too, so that the interviews stay as they were.
      await writeTests(t, papers, { userId: who.u, instituteId: inst, start: p.start, gain: p.gain, begin: Date.parse(`${starts}T00:00:00+05:30`), end: waking(now - (p.quiet ?? 0) * DAY - 5 * HOUR, now) }, dice(seed + 5));
      if (REAL[p.name]) await reported(t, who.u, inst, REAL[p.name]!, bank, now);
      await rebuildLearner(t, who.u);
    }

    // On the list, not here yet.
    for (const [i, name] of ['Harsh Patel', 'Suresh Babu'].entries()) {
      await t.run(sql`insert into members (institute_id, role, status, name, phone, roll_no, batch_id, created_at) values (${inst}, 'student', 'invited', ${name}, ${`+91555009910${i}`}, ${`DEC-${30 + i}`}, ${b}, ${new Date(now - 6 * DAY).toISOString()})`);
    }
    // Used the class link and waits to be let in.
    const at = new Date(waking(now - 5 * HOUR, now)).toISOString();
    const u = (await t.one<{ id: string }>(sql`insert into users (name, email, phone, password_hash, created_at) values ('Nikhil Joshi', 'nikhil@example.com', '+915550099200', ${hash}, ${at}) returning id`))!.id;
    const m = (await t.one<{ id: string }>(sql`insert into members (institute_id, user_id, role, status, name, email, phone, batch_id, request, created_at)
      values (${inst}, ${u}, 'student', 'requested', 'Nikhil Joshi', 'nikhil@example.com', '+915550099200', ${b}, ${json({ name: 'Nikhil Joshi', phone: '+915550099200', email: 'nikhil@example.com', rollNo: '', at })}, ${at}) returning id`))!.id;
    await note('member.requested', { id: u, name: 'Nikhil Joshi' }, now - 5 * HOUR, m, { batch: 'December evening' });

    // The teacher has read the main student's latest report.
    const last = await t.one<{ id: string; at: string }>(sql`select i.id, i.counted_at as at from interviews i join users u on u.id = i.user_id where u.email = 'arjun@example.com' and i.retake_of is null order by i.counted_at desc limit 1`);
    if (last) await t.run(sql`insert into report_comments (interview_id, author_id, author_name, body, created_at) values (${last.id}, ${teacher.u}, 'Captain D. Rao', 'Much clearer than last week. Say the alarm first, and then the rest in the same order every time. Do the fire drill once more before Monday.', ${new Date(Math.min(Date.parse(last.at) + 1.2 * HOUR, now)).toISOString()})`);
  });
  // Marks off what they have already done.
  for (const st of await db.many<{ user_id: string }>(sql`select m.user_id from members m join institutes i on i.id = m.institute_id where i.name = ${NAME} and m.role = 'student' and m.user_id is not null`)) {
    const i = await db.one<{ id: string; kind: string; assignment_id: string | null; counted_at: string }>(sql`select id, kind, assignment_id, counted_at from interviews where user_id = ${st.user_id} and kind = 'mock' order by counted_at desc limit 1`);
    await settleAssignments(db, st.user_id, i ?? undefined);
  }
  await db.run(sql`update assignment_done d set done_at = i.counted_at from interviews i join institutes n on n.id = i.institute_id where i.id = d.interview_id and n.name = ${NAME}`);
  await db.run(sql`update assignment_done d set done_at = c.finished_at from cet_attempts c join institutes n on n.id = c.institute_id where c.id = d.attempt_id and n.name = ${NAME}`);
  await s.usage.flush();
  return `Made "${NAME}". Everyone in it is invented.

  Student   arjun@example.com
  First day imran@example.com
  Teacher   teacher@example.com
  Owner     owner@example.com
  Password  ${password}

Open ${cfg.publicUrl}/login. The first browser that signs in as Arjun becomes Arjun’s device.
Run the same command again to start over, or add --remove to take it away.`;
}

const device = (t: Db, userId: string, label: string, status: 'active' | 'pending', made: number, seen: number) =>
  t.run(sql`insert into devices (user_id, key_id, public_key, label, status, last_seen_at, created_at) values (${userId}, ${randomBytes(24).toString('base64url')}, ${json({ sample: true })}, ${label}, ${status}, ${new Date(seen).toISOString()}, ${new Date(made).toISOString()})`);

interface Life {
  p: Sketch;
  who: { u: string; m: string };
  inst: string;
  bank: BankQuestion[];
  starts: string;
  now: number;
  r: () => number;
  form: Form | null;
  /** Where in the list of companies they begin. */
  first: number;
}

interface Row {
  round: Round;
  area: Area;
  slot: number;
  mark: number;
  unsafe: boolean;
  topicId: string;
  topic: string;
  questionId: string;
  question: string;
  said: { answer: string; better: string; reason: string };
}

/** The student's own words that decided the mark, as a marker would copy them. */
function quoteOf(answer: string, mark: number): string {
  const parts = (answer.match(/[^.!?\n]+[.!?]+/g) ?? []).map((x) => x.trim()).filter((x) => !LOST.includes(x) && !LOST.some((l) => l.includes(x)));
  const fits = parts.filter((x) => { const n = x.split(/\s+/).length; return n >= 4 && n <= 25; });
  return (mark >= 3 ? fits[0] : fits[fits.length - 1]) ?? '';
}

/** Real interviews some of them have been to, for the company rooms. The questions are ones candidates report (docs/research/companies.md). */
const REAL: Record<string, Array<{ company: string; days: number; stage: 'test' | 'interview'; outcome: 'waiting' | 'next' | 'selected' | 'not_selected'; notes: string }>> = {
  'Ananya Iyer': [{ company: 'anglo-eastern', days: 9, stage: 'interview', outcome: 'selected', notes: 'Three people, about twenty minutes. They asked for the detail behind every answer about my hobby.' }],
  'Sneha Reddy': [{ company: 'synergy', days: 6, stage: 'interview', outcome: 'waiting', notes: 'Fast questions, one after the other. The physics was simple, but they wanted the reason.' }, { company: 'synergy', days: 20, stage: 'test', outcome: 'next', notes: 'Time was short in the maths part. The English was easy.' }],
  'Rohan Kulkarni': [{ company: 'great-eastern', days: 12, stage: 'interview', outcome: 'not_selected', notes: 'I could not explain why a ship floats, and after that I was nervous.' }],
  'Neha Chauhan': [{ company: 'fleet', days: 15, stage: 'interview', outcome: 'next', notes: 'Friendly. One of them was a chief engineer.' }],
};
async function reported(t: Db, userId: string, inst: string, list: (typeof REAL)[string], bank: BankQuestion[], now: number): Promise<void> {
  for (const x of list) {
    const own = bank.filter((q) => q.companies?.includes(x.company) && !/[{}]/.test(q.text)).slice(0, 5).map((q) => ({ text: q.text, state: 'used', questionId: q.id }));
    const at = new Date(waking(now - (x.days - 1) * DAY, now)).toISOString();
    await t.run(sql`insert into field_reports (user_id, institute_id, company, held_on, stage, outcome, questions, notes, status, created_at, updated_at)
      values (${userId}, ${inst}, ${x.company}, ${indiaDate(now - x.days * DAY)}, ${x.stage}, ${x.outcome}, ${json(x.stage === 'test' ? [] : own)}, ${x.notes}, 'done', ${at}, ${at})`);
  }
}

/** One student's course so far, a day at a time. */
async function live(t: Db, { p, who, inst, bank, starts, now, r, form, first }: Life): Promise<void> {
  const events = new Map<string, MarkEvent[]>();
  const mastery = new Map<string, Mastery>();
  const lastAsked = new Map<string, string>();
  /** For the fair play notes. A dice of their own, so that they do not change the marks. */
  const chance = dice(p.name.length * 7_919 + 11);
  const person = new SamplePerson(dice(p.name.length * 104_729 + p.name.charCodeAt(0)));
  /** Some topics suit a person and some do not. */
  const knack = new Map(TOPICS.map((x) => [x.id, (r() - 0.5) * 0.46]));
  const begin = Date.parse(`${starts}T00:00:00+05:30`);
  const end = waking(now - (p.quiet ?? 0) * DAY - 4 * HOUR, now);
  const mark = (topicId: string, at: number): number => {
    const far = Math.min(1, (at - begin) / (90 * DAY));
    const seen = mastery.get(topicId)?.attempts ?? 0;
    const skill = p.start - 0.05 + p.gain * far + knack.get(topicId)! + Math.min(0.08, seen * 0.012);
    return Math.max(0, Math.min(4, Math.round((skill + (r() - 0.5) * 0.42) * 4)));
  };
  const learn = (topicId: string, m: number, source: 'interview' | 'practice', at: string) => {
    const list = events.get(topicId) ?? [];
    list.push({ mark: m, source, counts: true, at });
    events.set(topicId, list);
    mastery.set(topicId, replayMastery(topicId, list));
  };
  const answer = (q: { questionId: string; topicId: string; key: string; round: Area; company?: Company }, m: number, unsafe: boolean) => {
    const about = q.company?.facts.map((f) => f.text) ?? [];
    const raw = (SPOKEN[q.questionId.split('.').pop()!] ?? q.key).replace('{facts}', `You are based on what I read on your own site. ${about.slice(0, 3).join(' ')}`).replace('{fact}', about[2] ?? about[0] ?? '');
    const full = fillIn(raw, form)?.text ?? raw;
    const [first = full, ...others] = full.match(/[^.!?]+[.!?]+/g)?.map((x) => x.trim()) ?? [full];
    const rest = others.join(' ');
    if (unsafe) return { answer: UNSAFE[q.topicId]!.said, better: full, reason: UNSAFE[q.topicId]!.why };
    if (m >= 4) return { answer: full, better: full, reason: q.round === 'hr' ? 'Specific and honest, with a real example. This sounds like you, not like a prepared speech.' : 'Correct and complete, and you gave the reason without being asked.' };
    if (m === 3) return { answer: full, better: `${full} Then stop, and wait for the next question.`, reason: q.round === 'hr' ? 'A clear answer with a real example. Say the main point first next time.' : 'Correct, with the reason. You took a while to reach the main point.' };
    if (m === 2) return { answer: first, better: full, reason: rest ? `The main idea is there, but you stopped too early. Add this: ${lower(rest)}` : 'The main idea is there. Give the reason as well.' };
    if (m === 1) return { answer: one(VAGUE[q.round], r), better: full, reason: q.round === 'hr' ? 'Anyone could say this. Give one thing that really happened to you.' : 'This is too general. The main point is missing.' };
    return { answer: one(LOST, r), better: full, reason: 'You did not give an answer. Even one correct sentence earns something.' };
  };

  const area = (topicId: string) => topicById(topicId)!.round;
  let rooms = first;
  const reply = (round: Round, slot: number, x: PlanSlot, m: number, unsafe: boolean, company?: Company): Row =>
    ({ round, area: area(x.topicId), slot, mark: m, unsafe, topicId: x.topicId, topic: x.topic, questionId: x.questionId, question: x.question, said: answer({ ...x, round: area(x.topicId), company }, m, unsafe) });
  /** An interview that has taken place, with its turns, marks and report. */
  const hold = async (id: string, plan: SessionPlan, rows: Row[], at: number, retakeOf: string | null, last: boolean) => {
    const kind = plan.kind;
    const iso = new Date(at).toISOString();
    const watch = watchLevel('mocks', kind);
    const moods = at > now - NOTICES * DAY;
    await t.run(sql`insert into interviews (id, user_id, institute_id, status, kind, plan, course, current_round, counted_at, completed_at, created_at, updated_at, watch, moods, retake_of)
      values (${id}, ${who.u}, ${inst}, 'complete', ${kind}, ${json(plan)}, ${p.course}, ${planRounds(plan).at(-1)!}, ${iso}, ${new Date(at + 0.3 * HOUR).toISOString()}, ${iso}, ${iso}, ${watch}, ${moods}, ${retakeOf})`);
    if (moods) {
      person.returns();
      const turns = planRounds(plan).flatMap((round, n) => {
        const when = new Date(at + n * 0.1 * HOUR).toISOString();
        return person.round(rows.filter((x) => x.round === round)).map((x, seq) => sql`(${randomUUID()}, ${id}, ${round}, ${seq + 1}, ${x.role}, ${x.text}, ${x.slot}, ${x.kind}, ${x.purpose}, ${x.mood ? json(x.mood) : null}, ${when}::timestamptz)`);
      });
      await t.run(sql`insert into interview_turns (id, interview_id, round, seq, role, text, slot, kind, purpose, mood, created_at) values ${join(turns)}`);
    }
    let minutes = 0;
    for (const round of planRounds(plan)) {
      const { length } = plan.rounds[round]!.slots;
      const ms = Math.round((length * (55 + r() * 45) + 40) * 1_000);
      minutes += ms / 60_000;
      // Better students also look up more.
      const faced = Math.min(0.96, 0.62 + p.start * 0.3 + chance() * 0.12);
      const seen: Seen | null = watch === 'camera' ? { camera: 'on', watched: ms, seen: Math.round(ms * (0.97 + chance() * 0.03)), faced: Math.round(ms * faced) } : null;
      await t.run(sql`insert into interview_rounds (interview_id, round, status, elapsed_ms, watch) values (${id}, ${round}, 'complete', ${ms}, ${seen ? json(seen) : null})`);
      const notice = (what: NoticeKind, slot: number, seconds: number) => saveNotice(t, id, round, { id: randomUUID(), kind: what, slot, at: (slot + 0.4) * (ms / length), seconds });
      if (last && p.odd) {
        if (round === 'technical') await notice('left', 1, 21);
        if (round === 'core') {
          await notice('left', 0, 34);
          await notice('company', 2, 12);
        }
      } else if (chance() < 0.12) await notice(seen && chance() < 0.5 ? 'aside' : 'left', Math.floor(chance() * length), 4 + Math.floor(chance() * 5));
    }
    await settleFairPlay(t, id);
    for (const x of rows) {
      const mid = markId(id, x.round, x.slot);
      await t.run(sql`insert into answer_marks (id, user_id, institute_id, interview_id, source, round, slot, topic_id, question_id, question, answer, better, mark, reason, unsafe, ai_mark, ai_reason, ai_unsafe, quote, counts, benchmark, created_at)
        values (${mid}, ${who.u}, ${inst}, ${id}, 'interview', ${x.round}, ${x.slot}, ${x.topicId}, ${x.questionId}, ${x.question}, ${x.said.answer}, ${x.said.better}, ${x.mark}, ${x.said.reason}, ${x.unsafe}, ${x.mark}, ${x.said.reason}, ${x.unsafe}, ${quoteOf(x.said.answer, x.mark)}, ${retakeOf === null}, ${plan.benchmark}, ${iso})`);
    }
    const percent = percentOf(rows.map((x) => ({ round: x.round, mark: x.mark })))!;
    await t.run(sql`insert into reports (interview_id, user_id, institute_id, percent, minutes, body, provider, model, created_at)
      values (${id}, ${who.u}, ${inst}, ${percent}, ${Math.max(1, Math.round(minutes))}, ${json(words(rows, percent))}, 'sample', 'sample', ${new Date(at + 0.35 * HOUR).toISOString()})`);
  };

  for (let day = begin; day <= end; day += DAY) {
    const week = courseWeek(starts, day + 6 * HOUR)!;
    const today = COURSE_WEEKS[week - 1]!;
    const inWeek = (day - begin) / DAY - (week - 1) * 7;
    const last = day + DAY > end;
    // Whoever is there to show something shows it on their last day.
    const shows = last && (p.odd || p.unsafe || p.ready);
    if (r() > p.pace / 7 && inWeek > 0 && !shows) continue;
    const at = Math.min(day + (16 + r() * 5) * HOUR, end);
    const weekStart = begin + (week - 1) * 7 * DAY;
    const done = (await t.many<{ kind: CourseKind }>(sql`select kind from interviews where user_id = ${who.u} and retake_of is null and counted_at >= ${new Date(weekStart).toISOString()}::timestamptz`)).map((x) => x.kind);
    const kind = last && p.odd ? 'mock' : last && p.ready ? 'panel' : recommendKind(done, today.benchmark, week);
    const company = kind === 'panel' ? COMPANIES[rooms++ % COMPANIES.length] : undefined;
    const plan = buildPlan({ kind, courseId: p.course, week, bank, mastery, lastAsked, seed: Math.floor(r() * 2 ** 31), now: at, form, ...(company ? { company } : {}) });
    const id = randomUUID();
    const iso = new Date(at).toISOString();
    const rows: Row[] = [];
    for (const round of planRounds(plan)) {
      plan.rounds[round]!.slots.forEach((x, slot) => {
        const unsafe = p.unsafe === x.topicId;
        const m = unsafe ? 0 : mark(x.topicId, at);
        rows.push(reply(round, slot, x, m, unsafe, companyById(plan.company)));
      });
    }
    // An unsafe answer that nobody has talked about yet has to be in the record.
    if (last && p.unsafe && !rows.some((x) => x.unsafe)) {
      const q = bank.find((x) => x.topicId === p.unsafe)!;
      const swap = rows.find((x) => x.area === 'core') ?? rows[rows.length - 1]!;
      Object.assign(swap, { mark: 0, area: 'core', unsafe: true, topicId: q.topicId, topic: topicById(q.topicId)!.name, questionId: q.id, question: q.text, said: answer({ questionId: q.id, topicId: q.topicId, key: q.key, round: 'core' }, 0, true) });
    }
    await hold(id, plan, rows, at, null, last);
    for (const x of rows) {
      learn(x.topicId, x.mark, 'interview', iso);
      lastAsked.set(x.questionId, iso);
    }

    // A few practice answers afterwards, on what went badly.
    // The main student went over the weakest answers of the last one a second time.
    if (last && p.ready) {
      const again = weakest(rows.map((x) => ({ ...x, of: plan.rounds[x.round]!.slots[x.slot]! })));
      const second = retakePlan(plan, id, again.map((x) => x.of));
      const better = again.map((x, slot) => reply('panel', slot, x.of, Math.min(4, x.mark + 1 + (slot ? 1 : 0)), false, companyById(plan.company)));
      if (again.length) await hold(randomUUID(), second, better, Math.min(at + 0.7 * HOUR, now - 0.5 * HOUR), id, false);
    }

    const poor = rows.filter((x) => x.mark <= 2 && !x.unsafe).slice(0, r() < 0.55 ? Math.ceil(r() * 3) : 0);
    for (const [i, x] of poor.entries()) {
      const again = Math.min(4, x.mark + 1 + (r() < 0.4 ? 1 : 0));
      const when = new Date(at + (0.6 + i * 0.05) * HOUR).toISOString();
      const said = answer({ questionId: x.questionId, topicId: x.topicId, key: '', round: x.area }, again, false);
      await t.run(sql`insert into answer_marks (id, user_id, institute_id, source, round, topic_id, question_id, question, answer, better, mark, reason, ai_mark, ai_reason, counts, created_at)
        values (${randomUUID()}, ${who.u}, ${inst}, 'practice', ${x.area}, ${x.topicId}, ${x.questionId}, ${x.question}, ${said.answer}, ${said.better}, ${again}, ${said.reason}, ${again}, ${said.reason}, true, ${when})`);
      learn(x.topicId, again, 'practice', when);
    }
  }
}

function words(rows: Array<{ mark: number; unsafe: boolean; topic: string; topicId: string; area: string }>, percent: number) {
  const best = [...rows].filter((x) => x.mark >= 3).sort((a, b) => b.mark - a.mark);
  const poor = [...rows].filter((x) => x.mark <= 2).sort((a, b) => Number(b.unsafe) - Number(a.unsafe) || a.mark - b.mark);
  const first = poor[0];
  const summary = [
    percent >= 75 ? 'You answered with confidence and gave reasons, not only facts.' : percent >= 55 ? 'You know most of this, and it shows when you take a moment before you speak.' : 'You tried every question, but many answers stopped before the main point.',
    best[0] ? `Your answer on ${best[0].topic} was the clearest one.` : '',
    first?.unsafe ? `Your answer on ${first.topic} would have put you in danger. Learn that one before anything else.` : first ? `You lost the most on ${first.topic}. Practise that first.` : 'Keep the same calm pace in the next one.',
  ];
  const seen = new Set<string>();
  return {
    summary: summary.filter(Boolean).join(' '),
    communication: percent >= 70 ? 'You spoke in full sentences and at a steady pace. Two answers were longer than they needed to be.' : 'You spoke clearly, but you often began before you had decided what to say. Take two seconds first.',
    strengths: best.slice(0, 2).map((x) => (x.area === 'hr' ? `You gave a real example when you were asked about ${x.topic}.` : `You explained ${x.topic} correctly and said why.`)),
    priorities: poor.filter((x) => !seen.has(x.topicId) && seen.add(x.topicId)).slice(0, 3).map((x) => ({
      topicId: x.topicId, topic: x.topic,
      action: x.unsafe ? 'Read the lesson, then say the right steps aloud, in order, until you do not have to think.' : x.area === 'hr' ? 'Write down one thing that really happened to you, and tell it in four sentences.' : 'Read the lesson, then answer three practice questions and give the reason each time.',
    })),
  };
}
