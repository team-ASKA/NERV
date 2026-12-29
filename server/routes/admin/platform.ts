/** Running the platform: institutes, accounts, health, cost, and the log. */

import { Type } from 'typebox';
import { audit, olderThan, who, type Institute } from '../../access.js';
import { issueLink } from '../../auth/accounts.js';
import { and, sql } from '../../db/index.js';
import { conflict, invalid, notFound } from '../../errors.js';
import { enqueue } from '../../jobs/queue.js';
import { cleanEmail, cleanPhone, line } from '../../lib/contact.js';
import { indiaDate, indiaDayStart, isDate, DAY } from '../../lib/time.js';
import { RUPEES, type Metric } from '../../lib/usage.js';
import { checkAll } from '../../ops/check.js';
import { troubles } from '../../ops/watch.js';
import { addPeople } from '../../people/roster.js';
import type { App, Services } from '../../services.js';
import { DateText, IdParams, Maybe, Text, Uuid } from '../schemas.js';
import type * as V from '../../../shared/views.js';

const RESET_HOURS = 24;
const Limits = {
  name: Text(160, 2),
  seatLimit: Type.Integer({ minimum: 1, maximum: 5_000 }),
  maxDevices: Type.Integer({ minimum: 1, maximum: 3 }),
  dailySessions: Type.Integer({ minimum: 1, maximum: 10 }),
  totalSessions: Type.Integer({ minimum: 1, maximum: 1_000 }),
};

export function platformRoutes(app: App, s: Services): void {
  const { db, jobs, cfg } = s;
  const read = { gate: 'admin', limit: 'staffRead' } as const;
  const write = { gate: 'admin', limit: 'staffWrite' } as const;

  app.get('/admin/overview', { config: read }, async (): Promise<V.AdminOverview> => {
    const [institutes, questions, work, today, attention] = await Promise.all([
      db.many<Institute & { students: number; today: number; active: number; owner: string | null; cost: number }>(sql`
        select i.*,
          (select count(*)::int from members m where m.institute_id = i.id and m.role = 'student' and m.status in ('invited','active','paused')) as students,
          (select count(*)::int from interviews v where v.institute_id = i.id and v.counted_at >= ${indiaDayStart()}::timestamptz) as today,
          (select count(*)::int from members m join learner_stats st on st.user_id = m.user_id where m.institute_id = i.id and m.role = 'student' and m.status = 'active' and st.last_active_at > now() - interval '7 days') as active,
          (select m.name from members m where m.institute_id = i.id and m.role = 'owner' and m.status <> 'left' order by m.created_at limit 1) as owner
          from institutes i order by lower(i.name)`),
      db.one<{ draft: number; approved: number; rejected: number }>(sql`
        select count(*) filter (where status = 'draft')::int as draft, count(*) filter (where status = 'approved')::int as approved, count(*) filter (where status = 'rejected')::int as rejected from questions`),
      db.one<{ waiting: number; failed: number }>(sql`select count(*) filter (where status in ('queued','running'))::int as waiting, count(*) filter (where status = 'failed')::int as failed from jobs where kind = 'report'`),
      db.one<{ n: number }>(sql`select count(*)::int as n from interviews where counted_at >= ${indiaDayStart()}::timestamptz`),
      troubles(s),
    ]);
    return {
      attention: attention.map((t) => t.text),
      institutes: institutes.map((i) => ({
        id: i.id, name: i.name, status: i.status, seatLimit: i.seat_limit, maxDevices: i.max_devices, dailySessions: i.daily_sessions, totalSessions: i.total_sessions,
        students: i.students, activeThisWeek: i.active, today: i.today, owner: i.owner, contactName: i.contact_name, contactPhone: i.contact_phone, contactEmail: i.contact_email, createdAt: i.created_at,
      })),
      questions: questions!, reports: work!, interviewsToday: today!.n,
    };
  });

  // --- institutes ---------------------------------------------------------------

  app.post('/admin/institutes', {
    config: write,
    schema: { body: Type.Object({ ...Limits, ownerName: Text(120, 1), ownerEmail: Maybe(Text(254)), ownerPhone: Maybe(Text(40)) }) },
  }, async (req, reply): Promise<{ id: string; owner: V.NewPerson }> => {
    const b = req.body;
    const name = line(b.name, 160);
    if (name.length < 2) throw invalid('Enter the institute’s name.', 'name');
    const { id, owner } = await db.tx(async (t) => {
      const i = await t.one<{ id: string }>(sql`insert into institutes (name, seat_limit, max_devices, daily_sessions, total_sessions) values (${name}, ${b.seatLimit}, ${b.maxDevices}, ${b.dailySessions}, ${b.totalSessions}) returning id`);
      const r = await addPeople(t, [{ name: b.ownerName, email: b.ownerEmail, phone: b.ownerPhone }], { instituteId: i!.id, role: 'owner', batchId: null, createdBy: who(req).user.id, invite: true });
      const owner = r.added[0];
      if (!owner) throw invalid(`${r.skipped[0]!.reason}.`, /mobile/.test(r.skipped[0]!.reason) ? 'ownerPhone' : /email/.test(r.skipped[0]!.reason) ? 'ownerEmail' : 'ownerName');
      await audit(t, req, { action: 'institute.created', instituteId: i!.id, detail: { name } });
      return { id: i!.id, owner };
    });
    reply.status(201);
    return { id, owner: { id: owner.id, name: owner.name, phone: owner.phone, email: owner.email, joinCode: owner.code! } };
  });

  app.patch('/admin/institutes/:id', {
    config: write, schema: { params: IdParams, body: Type.Partial(Type.Object({ ...Limits, status: Type.Union([Type.Literal('active'), Type.Literal('suspended')]) })) },
  }, async (req) => {
    const b = req.body;
    const i = await db.one<Institute>(sql`select * from institutes where id = ${req.params.id}`);
    if (!i) throw notFound('That institute');
    const name = b.name === undefined ? i.name : line(b.name, 160);
    if (name.length < 2) throw invalid('Enter the institute’s name.', 'name');
    await db.run(sql`update institutes set name = ${name}, seat_limit = ${b.seatLimit ?? i.seat_limit}, max_devices = ${b.maxDevices ?? i.max_devices}, daily_sessions = ${b.dailySessions ?? i.daily_sessions},
      total_sessions = ${b.totalSessions ?? i.total_sessions}, status = ${b.status ?? i.status}, updated_at = now() where id = ${i.id}`);
    await audit(db, req, { action: b.status && b.status !== i.status ? `institute.${b.status}` : 'institute.edited', instituteId: i.id, detail: Object.fromEntries((['name', 'seatLimit', 'maxDevices', 'dailySessions', 'totalSessions', 'status'] as const).flatMap((k) => (b[k] === undefined ? [] : [[k, b[k]]]))) });
    return { saved: true };
  });

  // --- accounts ------------------------------------------------------------------

  app.get('/admin/people', { config: read, schema: { querystring: Type.Object({ q: Maybe(Text(120)), staff: Maybe(Type.Boolean()) }) } }, async (req): Promise<{ people: V.PersonLine[] }> => {
    const q = line(req.query.q, 120).toLowerCase();
    const digits = q.replace(/\D/g, '');
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    const rows = await db.many<{ id: string; name: string; email: string | null; phone: string | null; platform_role: V.PlatformRole | null; disabled_at: string | null; totp: boolean; last_login_at: string | null; created_at: string; role: V.Role | null; status: V.MemberStatus | null; institute: string | null; institute_id: string | null }>(sql`
      select u.id, coalesce(nullif(u.name, ''), m.name, '') as name, u.email, u.phone, u.platform_role, u.disabled_at, u.totp_enabled_at is not null as totp, u.last_login_at, u.created_at,
             m.role, m.status, i.name as institute, i.id as institute_id
        from users u left join members m on m.user_id = u.id and m.status <> 'left' left join institutes i on i.id = m.institute_id
       where ${and([
         ...(q ? [sql`(lower(u.name) like ${like} or u.email like ${like} ${digits.length >= 4 ? sql`or u.phone like ${`%${digits}%`}` : sql``})`] : []),
         ...(req.query.staff ? [sql`(u.platform_role is not null or m.role in ('owner','teacher'))`] : []),
       ])} order by u.platform_role is null, u.last_login_at desc nulls last limit 100`);
    return {
      people: rows.map((r) => ({
        id: r.id, name: r.name, email: r.email, phone: r.phone, platformRole: r.platform_role, disabled: r.disabled_at !== null, secondFactor: r.totp, lastSignInAt: r.last_login_at, createdAt: r.created_at,
        role: r.role, status: r.status, institute: r.institute, instituteId: r.institute_id, you: r.id === who(req).user.id,
      })),
    };
  });

  /** A reviewer or administrator who belongs to no institute. They set their own password with the link. */
  app.post('/admin/people', {
    config: write, schema: { body: Type.Object({ name: Text(120, 1), email: Text(254, 3), platformRole: Type.Union([Type.Literal('admin'), Type.Literal('reviewer')]) }) },
  }, async (req, reply) => {
    const email = cleanEmail(req.body.email);
    const name = line(req.body.name, 120);
    if (!email) throw invalid('That email address does not look right.', 'email');
    if (!name) throw invalid('Enter a name.', 'name');
    const r = await db.tx(async (t) => {
      if (await t.one(sql`select 1 as ok from users where email = ${email}`)) throw conflict('There is already an account with that email. Find it in the list and change its role.');
      const u = await t.one<{ id: string }>(sql`insert into users (name, email, platform_role) values (${name}, ${email}, ${req.body.platformRole}) returning id`);
      await audit(t, req, { action: 'account.created', detail: { userId: u!.id, platformRole: req.body.platformRole } });
      return { id: u!.id, resetToken: await issueLink(t, u!.id, 'reset', RESET_HOURS * 60, who(req).user.id) };
    });
    reply.status(201);
    return { ...r, hours: RESET_HOURS };
  });

  app.patch('/admin/people/:id', {
    config: write,
    schema: { params: IdParams, body: Type.Object({ platformRole: Maybe(Type.Union([Type.Literal('admin'), Type.Literal('reviewer'), Type.Null()])), disabled: Maybe(Type.Boolean()), email: Maybe(Text(254)), phone: Maybe(Text(40)) }) },
  }, async (req) => {
    const b = req.body;
    const id = req.params.id;
    if (id === who(req).user.id && (b.disabled || b.platformRole !== undefined)) throw conflict('You cannot change your own access. Ask another administrator.');
    await db.tx(async (t) => {
      const u = await t.one<{ id: string; email: string | null; phone: string | null; platform_role: string | null }>(sql`select id, email, phone, platform_role from users where id = ${id} for update`);
      if (!u) throw notFound('That account');
      const email = b.email === undefined ? u.email : b.email.trim() ? cleanEmail(b.email) : null;
      const phone = b.phone === undefined ? u.phone : b.phone.trim() ? cleanPhone(b.phone) : null;
      if ((b.email?.trim() && !email) || (b.phone?.trim() && !phone)) throw invalid('That email or phone number does not look right.', b.email?.trim() && !email ? 'email' : 'phone');
      if (!email && !phone) throw invalid('Keep at least one way to sign in.', 'email');
      await t.run(sql`update users set email = ${email}, phone = ${phone}, platform_role = ${b.platformRole === undefined ? u.platform_role : b.platformRole},
        disabled_at = ${b.disabled === undefined ? sql`disabled_at` : b.disabled ? sql`coalesce(disabled_at, now())` : sql`null`}, updated_at = now() where id = ${id}`);
      await t.run(sql`update members set email = ${email}, phone = ${phone}, updated_at = now() where user_id = ${id} and status <> 'left'`);
      // Any change of standing ends their open sessions, so it takes effect everywhere at once.
      if (b.disabled || b.platformRole !== undefined) await t.run(sql`delete from auth_sessions where user_id = ${id}`);
      await audit(t, req, { action: b.disabled === undefined ? 'account.changed' : b.disabled ? 'account.closed' : 'account.reopened', detail: { userId: id, fields: (['platformRole', 'disabled', 'email', 'phone'] as const).filter((k) => b[k] !== undefined), platformRole: b.platformRole } });
    });
    return { saved: true };
  });

  app.post('/admin/people/:id/:action', {
    config: write, schema: { params: Type.Object({ id: Uuid, action: Type.Union([Type.Literal('reset-password'), Type.Literal('sign-out'), Type.Literal('remove-second-factor')]) }) },
  }, async (req) => {
    const { id, action } = req.params;
    if (!(await db.one(sql`select 1 as ok from users where id = ${id}`))) throw notFound('That account');
    return db.tx(async (t) => {
      await audit(t, req, { action: `account.${action}`, detail: { userId: id } });
      if (action === 'reset-password') return { saved: true, resetToken: await issueLink(t, id, 'reset', RESET_HOURS * 60, who(req).user.id), hours: RESET_HOURS };
      if (action === 'remove-second-factor') await t.run(sql`update users set totp_enabled_at = null, totp_secret = null, totp_last_step = null, recovery_codes = '{}' where id = ${id}`);
      await t.run(sql`delete from auth_sessions where user_id = ${id}`);
      return { saved: true };
    });
  });

  // --- health ----------------------------------------------------------------------

  app.get('/admin/health', { config: read }, async (): Promise<V.HealthView> => {
    const [queue, failed, errors, ops, voice, size, sessions] = await Promise.all([
      db.many<{ kind: string; status: string; n: number; oldest: string | null }>(sql`select kind, status, count(*)::int as n, min(created_at) as oldest from jobs where status in ('queued','running','failed') group by kind, status`),
      db.many<{ id: string; kind: string; key: string; last_error: string | null; attempt: number; updated_at: string }>(sql`select id, kind, key, last_error, attempt, updated_at from jobs where status = 'failed' order by updated_at desc limit 20`),
      db.many<{ fingerprint: string; place: string; message: string; count: number; first_at: string; last_at: string; request_id: string | null }>(sql`select * from server_errors order by last_at desc limit 30`),
      db.many<{ kind: string; ok: boolean; detail: string; created_at: string }>(sql`select distinct on (kind) kind, ok, detail, created_at from ops_events order by kind, created_at desc`),
      // What students really waited, from the browser's own clock: last word to first sound.
      db.many<{ day: string; turns: number; p50: number | null; p95: number | null }>(sql`
        select ((created_at at time zone 'Asia/Kolkata')::date)::text as day, count(*)::int as turns,
               round(percentile_cont(0.5) within group (order by (timing->>'gap')::float8))::int as p50, round(percentile_cont(0.95) within group (order by (timing->>'gap')::float8))::int as p95
          from interview_turns where timing ? 'gap' and created_at > now() - interval '7 days' group by 1 order by 1 desc`),
      db.one<{ bytes: number; clips: number; clip_bytes: number }>(sql`select pg_database_size(current_database())::float8 as bytes, (select count(*)::int from voice_clips) as clips, (select coalesce(sum(length(audio)), 0)::float8 from voice_clips) as clip_bytes`),
      db.one<{ n: number }>(sql`select count(*)::int as n from interviews where status = 'active' and updated_at > now() - interval '10 minutes'`),
    ]);
    const steps = await db.one<{ silence: number | null; hear: number | null; think: number | null; speak: number | null }>(sql`
      select round(percentile_cont(0.5) within group (order by (timing->>'silence')::float8))::int as silence,
             round(percentile_cont(0.5) within group (order by (timing->>'hear')::float8))::int as hear,
             round(percentile_cont(0.5) within group (order by (timing->>'think')::float8))::int as think,
             round(percentile_cont(0.5) within group (order by (timing->>'speak')::float8))::int as speak
        from interview_turns where timing ? 'gap' and created_at > now() - interval '7 days'`);
    return {
      queue: queue.map((q) => ({ kind: q.kind, status: q.status, count: q.n, oldest: q.oldest })),
      failedJobs: failed.map((j) => ({ id: j.id, kind: j.kind, key: j.key, error: j.last_error, attempts: j.attempt, at: j.updated_at })),
      errors: errors.map((e) => ({ id: e.fingerprint, place: e.place, message: e.message, count: e.count, firstAt: e.first_at, lastAt: e.last_at, requestId: e.request_id })),
      scheduled: ops.map((o) => ({ kind: o.kind, ok: o.ok, detail: o.detail, at: o.created_at })),
      voice: { days: voice.map((v) => ({ day: v.day, turns: v.turns, p50: v.p50, p95: v.p95 })), steps: steps ?? {} },
      database: { bytes: size!.bytes, clips: size!.clips, clipBytes: size!.clip_bytes, kind: db.kind },
      interviewsNow: sessions!.n,
      services: { model: s.model.ready, speech: s.speech.ready, email: s.mail.on },
      server: { startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(), memoryMb: Math.round(process.memoryUsage().rss / 1048576), node: process.version, role: cfg.role },
    };
  });

  // Uses every paid service once, so not on opening the page.
  app.post('/admin/check', { config: { gate: 'admin', limit: 'heavyModel' } }, async (): Promise<{ findings: V.Finding[] }> => ({ findings: await checkAll(s) }));

  app.post('/admin/jobs/:id/retry', { config: write, schema: { params: IdParams } }, async (req) => {
    const j = await db.one<{ kind: string; key: string; payload: Record<string, unknown> }>(sql`select kind, key, payload from jobs where id = ${req.params.id} and status = 'failed'`);
    if (!j) throw notFound('That job');
    await enqueue(db, j.kind, j.key, j.payload, { again: true });
    jobs.kick();
    return { queued: true };
  });

  app.delete('/admin/errors/:fingerprint', { config: write, schema: { params: Type.Object({ fingerprint: Type.String({ pattern: '^[0-9a-f]{24}$' }) }) } }, async (req) => {
    await db.run(sql`delete from server_errors where fingerprint = ${req.params.fingerprint}`);
    return { done: true };
  });

  // --- use and cost ------------------------------------------------------------------

  app.get('/admin/usage', { config: read, schema: { querystring: Type.Object({ from: Maybe(DateText), to: Maybe(DateText) }) } }, async (req): Promise<V.UsageView> => {
    const to = req.query.to && isDate(req.query.to) ? req.query.to : indiaDate();
    const from = req.query.from && isDate(req.query.from) ? req.query.from : indiaDate(Date.parse(to) - 29 * DAY);
    if (from > to) throw invalid('The first day must be before the last.', 'from');
    await s.usage.flush();
    const [rows, counts] = await Promise.all([
      db.many<{ day: string; institute_id: string | null; metric: Metric; amount: number }>(sql`select day, institute_id, metric, sum(amount)::float8 as amount from usage_daily where day between ${from}::date and ${to}::date group by day, institute_id, metric`),
      db.many<{ institute_id: string | null; name: string | null; interviews: number; practice: number; students: number }>(sql`
        select a.institute_id, i.name, count(distinct a.interview_id)::int as interviews, count(*) filter (where a.source = 'practice')::int as practice, count(distinct a.user_id)::int as students
          from answer_marks a left join institutes i on i.id = a.institute_id
         where (a.created_at at time zone 'Asia/Kolkata')::date between ${from}::date and ${to}::date group by a.institute_id, i.name`),
    ]);
    const cost = (list: typeof rows) => list.reduce((n, r) => n + r.amount * (RUPEES[r.metric] ?? 0), 0);
    const round = (n: number) => Math.round(n * 100) / 100;
    const amount = (list: typeof rows) => Math.round(list.reduce((n, r) => n + r.amount, 0));
    const of = (...metrics: Metric[]) => rows.filter((r) => metrics.includes(r.metric));
    const [model, voice, hearing] = [of('live_in', 'live_out', 'llm_in', 'llm_out'), of('tts_chars'), of('stt_seconds')];
    const ids = [...new Set([...counts.map((c) => c.institute_id), ...rows.map((r) => r.institute_id)])];
    const names = new Map((await db.many<{ id: string; name: string }>(sql`select id, name from institutes`)).map((i) => [i.id, i.name]));
    return {
      from, to,
      rupees: round(cost(rows)),
      totals: { tokens: amount(model), letters: amount(voice), seconds: amount(hearing) },
      parts: { model: round(cost(model)), voice: round(cost(voice)), hearing: round(cost(hearing)) },
      days: [...new Set(rows.map((r) => r.day))].sort().map((day) => ({ day, rupees: round(cost(rows.filter((r) => r.day === day))) })),
      institutes: ids.map((id) => {
        const c = counts.find((x) => x.institute_id === id);
        return { id, name: id ? names.get(id) ?? 'Removed institute' : 'No institute', students: c?.students ?? 0, interviews: c?.interviews ?? 0, practice: c?.practice ?? 0, rupees: round(cost(rows.filter((r) => r.institute_id === id))) };
      }).sort((a, b) => b.rupees - a.rupees),
    };
  });

  app.get('/admin/log', { config: read, schema: { querystring: Type.Object({ before: Maybe(Uuid), institute: Maybe(Uuid), action: Maybe(Text(60)) }) } }, async (req): Promise<V.LogPage> => {
    const { before, institute, action } = req.query;
    const rows = await db.many<{ id: string; action: string; actor_name: string; detail: Record<string, unknown>; ip: string; created_at: string; member: string | null; institute: string | null }>(sql`
      select l.id, l.action, l.actor_name, l.detail, l.ip, l.created_at, coalesce(m.name, nullif(u.name, ''), u.email) as member, i.name as institute
        from audit_log l left join members m on m.id = l.member_id left join institutes i on i.id = l.institute_id left join users u on u.id::text = l.detail->>'userId'
       where ${and([
         ...(before ? [olderThan(before)] : []),
         ...(institute ? [sql`l.institute_id = ${institute}`] : []),
         ...(action ? [sql`l.action like ${`${action.replace(/[%_\\]/g, '')}%`}`] : []),
       ])} order by l.created_at desc, l.id desc limit 101`);
    const items = rows.slice(0, 100);
    return {
      items: items.map((r) => ({ id: r.id, action: r.action, by: r.actor_name, about: r.member, institute: r.institute, detail: r.detail, ip: r.ip, at: r.created_at })),
      next: rows.length > 100 ? items[items.length - 1]!.id : null,
    };
  });
}
