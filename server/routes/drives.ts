/** Centralized Maritime Sponsorship Drive Calendar & Student Application Tracker. */

import { Type } from 'typebox';
import { audit, batchIn, inScope, scopeOf, who } from '../access.js';
import { sql, type Db } from '../db/index.js';
import { forbidden, invalid, notFound } from '../errors.js';
import { block, line } from '../lib/contact.js';
import { isDate } from '../lib/time.js';
import type { App, Services } from '../services.js';
import { companyById } from '../../shared/companies.js';
import { CURATED_DRIVES, type DriveStatus, type DriveTrackStatus } from '../../shared/drives.js';
import { DateText, IdParams, InstituteQuery, Maybe, Text, Uuid } from './schemas.js';
import type * as V from '../../shared/views.js';

const StatusSchema = Type.Union([
  Type.Literal('open'),
  Type.Literal('closing_soon'),
  Type.Literal('upcoming'),
  Type.Literal('check_notice'),
  Type.Literal('closed'),
]);

const TrackSchema = Type.Union([
  Type.Literal('interested'),
  Type.Literal('applied'),
  Type.Literal('test_done'),
  Type.Literal('interview_scheduled'),
  Type.Literal('selected'),
  Type.Literal('not_selected'),
]);

interface CustomDriveRow {
  id: string;
  institute_id: string;
  company_id: string;
  title: string;
  intake: string;
  programme: string;
  status: DriveStatus;
  opens_on: string | null;
  closes_on: string | null;
  exam_on: string | null;
  eligibility: string;
  apply_url: string | null;
  notes: string;
  author_name: string;
  updated_at: string;
}

function safeUrl(raw: string | null | undefined): string | null {
  const trimmed = line(raw ?? '', 600);
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad');
    return u.toString();
  } catch {
    throw invalid('Enter a valid http or https link.', 'applyUrl');
  }
}

function checkDate(raw: string | null | undefined, field: string): string | null {
  if (!raw) return null;
  if (!isDate(raw)) throw invalid('Enter a valid YYYY-MM-DD date.', field);
  return raw;
}

export async function mergedDrives(db: Db, instituteId: string | null, userId?: string): Promise<{ drives: V.DriveItem[]; custom: CustomDriveRow[] }> {
  const [customRows, trackRows] = await Promise.all([
    instituteId
      ? db.many<CustomDriveRow>(sql`
          select id, institute_id, company_id, title, intake, programme, status, opens_on, closes_on, exam_on,
                 eligibility, apply_url, notes, author_name, updated_at
            from sponsorship_drives
           where institute_id = ${instituteId}
           order by case status when 'closing_soon' then 0 when 'open' then 1 when 'upcoming' then 2 when 'check_notice' then 3 else 4 end,
                    closes_on asc nulls last, updated_at desc limit 100`)
      : [],
    userId
      ? db.many<{ drive_key: string; status: DriveTrackStatus; notes: string; updated_at: string }>(sql`
          select drive_key, status, notes, updated_at from student_drive_tracks where user_id = ${userId}`)
      : [],
  ]);

  const byTrack = new Map(trackRows.map((t) => [t.drive_key, { status: t.status, notes: t.notes, updatedAt: t.updated_at }]));

  const instItems: V.DriveItem[] = customRows.map((r) => {
    const key = `inst:${r.id}`;
    const co = companyById(r.company_id);
    return {
      key,
      source: 'institute',
      id: r.id,
      companyId: r.company_id,
      companyName: co?.name ?? (r.company_id === 'imu-cet' ? 'Indian Maritime University' : 'Institute Notice'),
      title: r.title,
      programme: r.programme || 'DNS',
      intake: r.intake || 'Institute batch notice',
      cycle: r.closes_on ? `Closes ${r.closes_on}` : r.intake || 'Posted by your institute',
      status: r.status,
      opensOn: r.opens_on,
      closesOn: r.closes_on,
      examOn: r.exam_on,
      eligibility: r.eligibility,
      stages: [],
      applyUrl: r.apply_url,
      roomId: co?.id ?? null,
      paperId: null,
      hasPsychometric: Boolean(co && ['anglo-eastern', 'esm', 'great-eastern', 'msc', 'fleet', 'torm', 'bsm', 'maersk'].includes(co.id)),
      hasEssay: Boolean(co && ['anglo-eastern', 'esm', 'great-eastern'].includes(co.id)),
      note: r.notes,
      author: r.author_name || 'Your institute',
      track: byTrack.get(key) ?? null,
    };
  });

  const curatedItems: V.DriveItem[] = CURATED_DRIVES.map((d) => ({
    key: d.key,
    source: 'curated',
    id: null,
    companyId: d.companyId,
    companyName: d.companyName,
    title: d.title,
    programme: d.programme,
    intake: d.intake,
    cycle: d.cycle,
    status: d.defaultStatus,
    opensOn: null,
    closesOn: null,
    examOn: null,
    eligibility: d.eligibility,
    stages: [...d.stages],
    applyUrl: d.applyUrl,
    roomId: d.roomId ?? null,
    paperId: d.paperId ?? null,
    hasPsychometric: Boolean(d.hasPsychometric),
    hasEssay: Boolean(d.hasEssay),
    note: d.note,
    author: null,
    track: byTrack.get(d.key) ?? null,
  }));

  return { drives: [...instItems, ...curatedItems], custom: customRows };
}

export function driveRoutes(app: App, s: Services): void {
  const { db } = s;

  // --- Student Sponsorship Calendar & Application Tracker --------------------

  app.get('/drives', { config: { gate: 'learner', limit: 'read' } }, async (req): Promise<V.DrivesView> => {
    const c = who(req);
    const { drives } = await mergedDrives(db, c.member?.institute_id ?? null, c.user.id);
    return { drives };
  });

  app.put('/drives/track', {
    config: { gate: 'learner', limit: 'write' },
    schema: {
      body: Type.Object({
        driveKey: Text(120, 3),
        status: Type.Union([TrackSchema, Type.Null()]),
        notes: Maybe(Text(500)),
      }),
    },
  }, async (req): Promise<{ saved: true }> => {
    const c = who(req);
    const driveKey = line(req.body.driveKey, 120);
    if (!driveKey) throw invalid('Choose a drive to track.', 'driveKey');
    if (req.body.status === null) {
      await db.run(sql`delete from student_drive_tracks where user_id = ${c.user.id} and drive_key = ${driveKey}`);
      return { saved: true };
    }
    await db.run(sql`
      insert into student_drive_tracks (user_id, institute_id, drive_key, status, notes, updated_at)
      values (${c.user.id}, ${c.member?.institute_id ?? null}, ${driveKey}, ${req.body.status}, ${block(req.body.notes ?? '', 500)}, now())
      on conflict (user_id, drive_key) do update
         set status = excluded.status, notes = excluded.notes, institute_id = excluded.institute_id, updated_at = now()`);
    return { saved: true };
  });

  // --- Teacher Drive Management & Student Application Funnel -----------------

  const read = { gate: 'staff', limit: 'staffRead' } as const;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;

  app.get('/teach/drives', {
    config: read,
    schema: { querystring: Type.Object({ ...InstituteQuery.properties, batch: Maybe(Uuid) }) },
  }, async (req): Promise<V.TeachDrivesView> => {
    const scope = await scopeOf(db, req);
    if (req.query.batch) await batchIn(db, scope, req.query.batch);
    const { drives, custom } = await mergedDrives(db, scope.instituteId);
    const filter = sql`m.role = 'student' and m.status in ('active','paused') and m.user_id is not null and ${inScope(scope)} ${req.query.batch ? sql`and m.batch_id = ${req.query.batch}` : sql``}`;

    const tracks = await db.many<{ drive_key: string; member_id: string | null; name: string; status: DriveTrackStatus; notes: string; updated_at: string }>(sql`
      select t.drive_key, m.id as member_id, m.name, t.status, t.notes, t.updated_at
        from student_drive_tracks t
        join members m on m.user_id = t.user_id and m.institute_id = ${scope.instituteId}
       where ${filter}
       order by t.updated_at desc limit 500`);

    const byKey = new Map<string, typeof tracks>();
    for (const tr of tracks) byKey.set(tr.drive_key, [...(byKey.get(tr.drive_key) ?? []), tr]);

    const driveMap = new Map(drives.map((d) => [d.key, d]));
    const funnel = Array.from(byKey.entries())
      .map(([driveKey, list]) => {
        const meta = driveMap.get(driveKey);
        return {
          driveKey,
          title: meta?.title ?? driveKey,
          companyName: meta?.companyName ?? 'Maritime Drive',
          interested: list.filter((x) => x.status === 'interested').length,
          applied: list.filter((x) => x.status === 'applied').length,
          testDone: list.filter((x) => x.status === 'test_done').length,
          interviewScheduled: list.filter((x) => x.status === 'interview_scheduled').length,
          selected: list.filter((x) => x.status === 'selected').length,
          notSelected: list.filter((x) => x.status === 'not_selected').length,
          students: list.map((x) => ({
            memberId: x.member_id, name: x.name, status: x.status, notes: x.notes, updatedAt: x.updated_at,
          })),
        };
      })
      .sort((a, b) => b.students.length - a.students.length);

    return {
      custom: custom.map((r) => ({
        id: r.id, companyId: r.company_id, title: r.title, intake: r.intake, programme: r.programme,
        status: r.status, opensOn: r.opens_on, closesOn: r.closes_on, examOn: r.exam_on,
        eligibility: r.eligibility, applyUrl: r.apply_url, notes: r.notes, author: r.author_name, updatedAt: r.updated_at,
      })),
      drives,
      funnel,
    };
  });

  app.post('/teach/drives', {
    config: write,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({
        companyId: Maybe(Text(60)),
        title: Text(180, 2),
        intake: Maybe(Text(100)),
        programme: Maybe(Text(80)),
        status: Maybe(StatusSchema),
        opensOn: Maybe(Type.Union([DateText, Type.Null()])),
        closesOn: Maybe(Type.Union([DateText, Type.Null()])),
        examOn: Maybe(Type.Union([DateText, Type.Null()])),
        eligibility: Maybe(Text(500)),
        applyUrl: Maybe(Type.Union([Text(600), Type.Null()])),
        notes: Maybe(Text(1_500)),
      }),
    },
  }, async (req, reply) => {
    const scope = await scopeOf(db, req);
    if (scope.batches) throw forbidden('Only full-institute staff can manage institute-wide sponsorship drives.');
    const b = req.body;
    const title = line(b.title, 180);
    if (!title) throw invalid('Enter a title for this drive notice.', 'title');
    const c = who(req);
    const author = c.member?.name || c.user.name || 'Your institute';
    const row = await db.one<CustomDriveRow>(sql`
      insert into sponsorship_drives (
        institute_id, company_id, title, intake, programme, status, opens_on, closes_on, exam_on, eligibility, apply_url, notes, author_id, author_name
      ) values (
        ${scope.instituteId}, ${line(b.companyId ?? 'other', 60) || 'other'}, ${title}, ${line(b.intake ?? '', 100)},
        ${line(b.programme ?? 'DNS', 80) || 'DNS'}, ${b.status ?? 'open'},
        ${checkDate(b.opensOn, 'opensOn')}, ${checkDate(b.closesOn, 'closesOn')}, ${checkDate(b.examOn, 'examOn')},
        ${block(b.eligibility ?? '', 500)}, ${safeUrl(b.applyUrl)}, ${block(b.notes ?? '', 1_500)}, ${c.user.id}, ${author}
      ) returning *`);
    await audit(db, req, { action: 'drive.created', instituteId: scope.instituteId, detail: { title } });
    reply.status(201);
    return { id: row!.id };
  });

  app.patch('/teach/drives/:id', {
    config: write,
    schema: {
      params: IdParams,
      querystring: InstituteQuery,
      body: Type.Object({
        companyId: Maybe(Text(60)),
        title: Maybe(Text(180, 2)),
        intake: Maybe(Text(100)),
        programme: Maybe(Text(80)),
        status: Maybe(StatusSchema),
        opensOn: Maybe(Type.Union([DateText, Type.Null()])),
        closesOn: Maybe(Type.Union([DateText, Type.Null()])),
        examOn: Maybe(Type.Union([DateText, Type.Null()])),
        eligibility: Maybe(Text(500)),
        applyUrl: Maybe(Type.Union([Text(600), Type.Null()])),
        notes: Maybe(Text(1_500)),
      }),
    },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    if (scope.batches) throw forbidden('Only full-institute staff can manage institute-wide sponsorship drives.');
    const existing = await db.one<CustomDriveRow>(sql`select * from sponsorship_drives where id = ${req.params.id} and institute_id = ${scope.instituteId}`);
    if (!existing) throw notFound('That sponsorship drive');
    const b = req.body;
    const title = b.title === undefined ? existing.title : line(b.title, 180) || existing.title;
    await db.run(sql`
      update sponsorship_drives
         set company_id = ${b.companyId === undefined ? existing.company_id : line(b.companyId, 60) || 'other'},
             title = ${title},
             intake = ${b.intake === undefined ? existing.intake : line(b.intake, 100)},
             programme = ${b.programme === undefined ? existing.programme : line(b.programme, 80) || 'DNS'},
             status = ${b.status ?? existing.status},
             opens_on = ${b.opensOn === undefined ? existing.opens_on : checkDate(b.opensOn, 'opensOn')},
             closes_on = ${b.closesOn === undefined ? existing.closes_on : checkDate(b.closesOn, 'closesOn')},
             exam_on = ${b.examOn === undefined ? existing.exam_on : checkDate(b.examOn, 'examOn')},
             eligibility = ${b.eligibility === undefined ? existing.eligibility : block(b.eligibility, 500)},
             apply_url = ${b.applyUrl === undefined ? existing.apply_url : safeUrl(b.applyUrl)},
             notes = ${b.notes === undefined ? existing.notes : block(b.notes, 1_500)},
             updated_at = now()
       where id = ${existing.id}`);
    await audit(db, req, { action: 'drive.updated', instituteId: scope.instituteId, detail: { title } });
    return { saved: true };
  });

  app.delete('/teach/drives/:id', {
    config: write,
    schema: { params: IdParams, querystring: InstituteQuery },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    if (scope.batches) throw forbidden('Only full-institute staff can manage institute-wide sponsorship drives.');
    const existing = await db.one<{ id: string; title: string }>(sql`select id, title from sponsorship_drives where id = ${req.params.id} and institute_id = ${scope.instituteId}`);
    if (!existing) throw notFound('That sponsorship drive');
    await db.run(sql`delete from sponsorship_drives where id = ${existing.id}`);
    await audit(db, req, { action: 'drive.deleted', instituteId: scope.instituteId, detail: { title: existing.title } });
    return { deleted: true };
  });
}
