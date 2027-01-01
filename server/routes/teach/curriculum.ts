/** Teacher curriculum customization, institute resources (ebooks, PDFs, question banks), and custom question bank. */

import { Type } from 'typebox';
import { audit, batchIn, scopeOf, who, type Scope } from '../../access.js';
import { json, sql, type Db } from '../../db/index.js';
import { forbidden, invalid, notFound } from '../../errors.js';
import { block, line } from '../../lib/contact.js';
import type { App, Services } from '../../services.js';
import { COURSE_WEEKS, topicById } from '../../../shared/learning.js';
import { IdParams, InstituteQuery, Maybe, Text, Uuid } from '../schemas.js';
import type * as V from '../../../shared/views.js';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/epub+zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
]);

const WeekParams = Type.Object({ week: Type.Integer({ minimum: 1, maximum: 26 }) });

const TopicItem = Type.Object({
  id: Text(100, 1),
  name: Text(160, 1),
  round: Type.Union([Type.Literal('technical'), Type.Literal('core'), Type.Literal('hr')]),
  custom: Maybe(Type.Boolean()),
});

const ResourceKindSchema = Type.Union([
  Type.Literal('ebook'),
  Type.Literal('pdf'),
  Type.Literal('question_bank'),
  Type.Literal('notes'),
  Type.Literal('dpp'),
  Type.Literal('link'),
]);

const BankSubjectSchema = Type.Union([
  Type.Literal('physics'),
  Type.Literal('maths'),
  Type.Literal('chemistry'),
  Type.Literal('english'),
  Type.Literal('gk'),
  Type.Literal('aptitude'),
  Type.Literal('maritime'),
  Type.Literal('general'),
]);

const QuestionInput = Type.Object({
  subject: BankSubjectSchema,
  topic: Maybe(Text(120)),
  level: Maybe(Type.Integer({ minimum: 1, maximum: 3 })),
  text: Text(1_200, 4),
  options: Type.Array(Text(300, 1), { minItems: 4, maxItems: 4 }),
  answer: Type.Integer({ minimum: 0, maximum: 3 }),
  solution: Maybe(Text(1_200)),
  imageUrl: Maybe(Type.Union([Text(600), Type.Null()])),
});

export interface CurriculumRow {
  week: number;
  title: string;
  summary: string;
  topics: V.CurriculumTopicRef[];
  benchmark: boolean;
  updated_at: string;
}

export interface ResourceRow {
  id: string;
  institute_id: string;
  batch_id: string | null;
  batch_name?: string | null;
  week: number | null;
  kind: V.ResourceKind;
  subject?: V.BankSubject;
  chapter?: string;
  download_locked?: boolean;
  title: string;
  description: string;
  url: string | null;
  file_name: string | null;
  mime_type: string | null;
  file_size: number | null;
  has_file?: boolean;
  completed?: boolean;
  completed_count?: number;
  author_id: string | null;
  author_name: string;
  created_at: string;
}

interface BankRow {
  id: string;
  subject: V.BankSubject;
  topic: string;
  level: 1 | 2 | 3;
  text: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  solution: string;
  image_url?: string | null;
  author_id: string | null;
  author_name: string;
  created_at: string;
}

export const resourceView = (r: ResourceRow): V.ResourceItem => ({
  id: r.id,
  kind: r.kind,
  subject: r.subject ?? 'general',
  chapter: r.chapter ?? '',
  downloadLocked: Boolean(r.download_locked),
  title: r.title,
  description: r.description,
  week: r.week,
  batchId: r.batch_id,
  batchName: r.batch_name ?? null,
  url: r.url,
  hasFile: Boolean(r.has_file ?? r.file_name),
  fileName: r.file_name,
  mimeType: r.mime_type,
  fileSize: r.file_size,
  author: r.author_name,
  createdAt: r.created_at,
  ...(r.completed !== undefined ? { completed: Boolean(r.completed) } : {}),
  ...(r.completed_count !== undefined ? { completedCount: Number(r.completed_count) } : {}),
});

export async function mergedCurriculum(db: Db, instituteId: string): Promise<V.CurriculumWeekItem[]> {
  const overrides = await db.many<CurriculumRow>(sql`
    select week, title, summary, topics, benchmark, updated_at
      from institute_curriculum
     where institute_id = ${instituteId}
     order by week`);
  const byWeek = new Map(overrides.map((o) => [o.week, o]));
  const baseWeeks = COURSE_WEEKS.map((w) => {
    const o = byWeek.get(w.week);
    if (o) {
      return {
        week: o.week,
        title: o.title,
        summary: o.summary,
        benchmark: o.benchmark,
        topics: Array.isArray(o.topics) ? o.topics : [],
        customized: true,
        updatedAt: o.updated_at,
      };
    }
    return {
      week: w.week,
      title: w.title,
      summary: '',
      benchmark: w.benchmark,
      topics: w.topics.flatMap((id) => {
        const t = topicById(id);
        return t ? [{ id: t.id, name: t.name, round: t.round }] : [];
      }),
      customized: false,
      updatedAt: null,
    };
  });
  const extras = overrides
    .filter((o) => o.week > COURSE_WEEKS.length)
    .map((o) => ({
      week: o.week,
      title: o.title,
      summary: o.summary,
      benchmark: o.benchmark,
      topics: Array.isArray(o.topics) ? o.topics : [],
      customized: true,
      updatedAt: o.updated_at,
    }));
  return [...baseWeeks, ...extras];
}

function safeUrl(raw: string | null | undefined): string | null {
  const trimmed = line(raw ?? '', 600);
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
    return u.toString();
  } catch {
    throw invalid('Enter a valid http or https link.', 'url');
  }
}

export function safeFileName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._ -]/g, '_').trim().slice(0, 140);
  return cleaned || 'resource.bin';
}

function decodeUpload(file: { name: string; mimeType: string; dataBase64: string }): { name: string; mimeType: string; size: number; bytes: Buffer } {
  const mimeType = file.mimeType.toLowerCase().trim();
  if (!ALLOWED_MIME.has(mimeType)) {
    throw invalid('Upload a PDF, EPUB, DOCX, TXT, CSV, Markdown or JSON file.', 'file');
  }
  const cleanB64 = file.dataBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    throw invalid('That file could not be read. Try uploading it again.', 'file');
  }
  const bytes = Buffer.from(cleanB64, 'base64');
  if (!bytes.length) throw invalid('The uploaded file is empty.', 'file');
  if (bytes.length > MAX_FILE_BYTES) throw invalid('Files must be 20 MB or smaller.', 'file');
  if (mimeType === 'application/pdf' && bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw invalid('That file is not a valid PDF document.', 'file');
  }
  if ((mimeType === 'application/epub+zip' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') && (bytes[0] !== 0x50 || bytes[1] !== 0x4b)) {
    throw invalid('That file does not match its document format.', 'file');
  }
  return { name: safeFileName(file.name), mimeType, size: bytes.length, bytes };
}

function requireFullAccess(scope: Scope): void {
  if (scope.batches) throw forbidden('Only staff with full institute access or the owner can edit the institute-wide curriculum.');
}

export function curriculumRoutes(app: App, s: Services): void {
  const { db } = s;
  const read = { gate: 'staff', limit: 'staffRead' } as const;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;

  app.get('/teach/curriculum', { config: read, schema: { querystring: InstituteQuery } }, async (req): Promise<V.TeachCurriculumView> => {
    const scope = await scopeOf(db, req);
    const [weeks, resources, bank] = await Promise.all([
      mergedCurriculum(db, scope.instituteId),
      db.many<ResourceRow>(sql`
        select r.id, r.institute_id, r.batch_id, b.name as batch_name, r.week, r.kind, r.subject, r.chapter, r.download_locked,
               r.title, r.description, r.url, r.file_name, r.mime_type, r.file_size, (r.file_data is not null) as has_file,
               (select count(*)::int from resource_progress p where p.resource_id = r.id) as completed_count,
               r.author_id, r.author_name, r.created_at
          from institute_resources r left join batches b on b.id = r.batch_id
         where r.institute_id = ${scope.instituteId}
           ${scope.batches ? sql`and (r.batch_id is null or r.batch_id = any(${scope.batches}::uuid[]))` : sql``}
         order by r.subject, r.chapter, r.created_at desc limit 250`),
      db.many<BankRow>(sql`
        select id, subject, topic, level, text, options, answer, solution, image_url, author_id, author_name, created_at
          from institute_question_bank
         where institute_id = ${scope.instituteId}
         order by created_at desc limit 500`),
    ]);
    return {
      weeks,
      resources: resources.map(resourceView),
      bank: bank.map((q) => ({
        id: q.id, subject: q.subject, topic: q.topic, level: q.level, text: q.text,
        options: q.options, answer: q.answer, solution: q.solution, imageUrl: q.image_url ?? null, author: q.author_name, createdAt: q.created_at,
      })),
      canEditAll: scope.batches === null,
    };
  });

  app.put('/teach/curriculum/:week', {
    config: write,
    schema: {
      params: WeekParams,
      querystring: InstituteQuery,
      body: Type.Object({
        title: Text(160, 1),
        summary: Maybe(Text(1_200)),
        benchmark: Maybe(Type.Boolean()),
        topics: Type.Array(TopicItem, { maxItems: 25 }),
      }),
    },
  }, async (req): Promise<{ week: V.CurriculumWeekItem }> => {
    const scope = await scopeOf(db, req);
    requireFullAccess(scope);
    const title = line(req.body.title, 160);
    if (!title) throw invalid('Write a title for this week.', 'title');
    const summary = block(req.body.summary ?? '', 1_200);
    const seen = new Set<string>();
    const topics: V.CurriculumTopicRef[] = [];
    for (const t of req.body.topics) {
      const id = line(t.id, 100);
      const name = line(t.name, 160);
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      topics.push({ id, name, round: t.round, ...(t.custom ? { custom: true } : {}) });
    }
    const row = await db.one<CurriculumRow>(sql`
      insert into institute_curriculum (institute_id, week, title, summary, topics, benchmark, updated_by, updated_at)
      values (${scope.instituteId}, ${req.params.week}, ${title}, ${summary}, ${json(topics)}, ${Boolean(req.body.benchmark)}, ${who(req).user.id}, now())
      on conflict (institute_id, week) do update
         set title = excluded.title, summary = excluded.summary, topics = excluded.topics,
             benchmark = excluded.benchmark, updated_by = excluded.updated_by, updated_at = now()
      returning week, title, summary, topics, benchmark, updated_at`);
    await audit(db, req, { action: 'curriculum.updated', instituteId: scope.instituteId, detail: { week: req.params.week, title } });
    return {
      week: {
        week: row!.week, title: row!.title, summary: row!.summary, benchmark: row!.benchmark,
        topics: row!.topics, customized: true, updatedAt: row!.updated_at,
      },
    };
  });

  app.delete('/teach/curriculum/:week', {
    config: write,
    schema: { params: WeekParams, querystring: InstituteQuery },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    requireFullAccess(scope);
    await db.run(sql`delete from institute_curriculum where institute_id = ${scope.instituteId} and week = ${req.params.week}`);
    await audit(db, req, { action: 'curriculum.reset', instituteId: scope.instituteId, detail: { week: req.params.week } });
    return { reset: true };
  });

  // --- Resources (ebooks, PDFs, question banks, notes, links) ----------------

  app.post('/teach/resources', {
    config: write,
    bodyLimit: 28 * 1024 * 1024,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({
        kind: ResourceKindSchema,
        subject: Maybe(BankSubjectSchema),
        chapter: Maybe(Text(140)),
        downloadLocked: Maybe(Type.Boolean()),
        title: Text(180, 1),
        description: Maybe(Text(1_500)),
        week: Maybe(Type.Union([Type.Integer({ minimum: 1, maximum: 26 }), Type.Null()])),
        batchId: Maybe(Type.Union([Uuid, Type.Null()])),
        url: Maybe(Type.Union([Text(600), Type.Null()])),
        file: Maybe(Type.Object({
          name: Text(200, 1),
          mimeType: Text(140, 1),
          dataBase64: Type.String({ minLength: 4 }),
        })),
      }),
    },
  }, async (req, reply): Promise<{ resource: V.ResourceItem }> => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    if (b.batchId) await batchIn(db, scope, b.batchId);
    else if (scope.batches) throw forbidden('Choose one of your batches.');
    const title = line(b.title, 180);
    if (!title) throw invalid('Give this resource a title.', 'title');
    const url = safeUrl(b.url);
    const uploaded = b.file ? decodeUpload(b.file) : null;
    if (!url && !uploaded) throw invalid('Upload a file or add a web link.', 'file');
    const c = who(req);
    const authorName = c.member?.name || c.user.name || 'Your institute';
    const row = await db.one<ResourceRow>(sql`
      insert into institute_resources (
        institute_id, batch_id, week, kind, subject, chapter, download_locked, title, description, url,
        file_name, mime_type, file_size, file_data, author_id, author_name
      ) values (
        ${scope.instituteId}, ${b.batchId ?? null}, ${b.week ?? null}, ${b.kind}, ${b.subject ?? 'general'}, ${line(b.chapter ?? '', 140)}, ${Boolean(b.downloadLocked)}, ${title}, ${block(b.description ?? '', 1_500)}, ${url},
        ${uploaded?.name ?? null}, ${uploaded?.mimeType ?? null}, ${uploaded?.size ?? null}, ${uploaded?.bytes ?? null}, ${c.user.id}, ${authorName}
      )
      returning id, institute_id, batch_id, week, kind, subject, chapter, download_locked, title, description, url, file_name, mime_type, file_size, (file_data is not null) as has_file, author_id, author_name, created_at`);
    await audit(db, req, { action: 'resource.created', instituteId: scope.instituteId, detail: { kind: b.kind, title, downloadLocked: Boolean(b.downloadLocked) } });
    reply.status(201);
    return { resource: resourceView(row!) };
  });

  app.patch('/teach/resources/:id', {
    config: write,
    schema: {
      params: IdParams,
      querystring: InstituteQuery,
      body: Type.Object({
        kind: Maybe(ResourceKindSchema),
        subject: Maybe(BankSubjectSchema),
        chapter: Maybe(Text(140)),
        downloadLocked: Maybe(Type.Boolean()),
        title: Maybe(Text(180, 1)),
        description: Maybe(Text(1_500)),
        week: Maybe(Type.Union([Type.Integer({ minimum: 1, maximum: 26 }), Type.Null()])),
      }),
    },
  }, async (req): Promise<{ resource: V.ResourceItem }> => {
    const scope = await scopeOf(db, req);
    const existing = await db.one<ResourceRow>(sql`
      select id, institute_id, batch_id, week, kind, subject, chapter, download_locked, title, description, url,
             file_name, mime_type, file_size, (file_data is not null) as has_file, author_id, author_name, created_at
        from institute_resources
       where id = ${req.params.id} and institute_id = ${scope.instituteId}`);
    if (!existing) throw notFound('That resource');
    if (scope.batches && existing.author_id !== who(req).user.id && !(existing.batch_id && scope.batches.includes(existing.batch_id))) {
      throw forbidden('Only staff with access to this batch or the owner can edit it.');
    }
    const b = req.body;
    const title = b.title === undefined ? existing.title : line(b.title, 180) || existing.title;
    const updated = await db.one<ResourceRow>(sql`
      update institute_resources
         set kind = ${b.kind ?? existing.kind},
             subject = ${b.subject ?? existing.subject ?? 'general'},
             chapter = ${b.chapter === undefined ? existing.chapter ?? '' : line(b.chapter, 140)},
             download_locked = ${b.downloadLocked === undefined ? Boolean(existing.download_locked) : b.downloadLocked},
             title = ${title},
             description = ${b.description === undefined ? existing.description : block(b.description, 1_500)},
             week = ${b.week === undefined ? existing.week : b.week}
       where id = ${existing.id}
      returning id, institute_id, batch_id, week, kind, subject, chapter, download_locked, title, description, url, file_name, mime_type, file_size, (file_data is not null) as has_file, author_id, author_name, created_at`);
    await audit(db, req, { action: 'resource.updated', instituteId: scope.instituteId, detail: { title } });
    return { resource: resourceView(updated!) };
  });

  app.get('/teach/resources/:id/file', {
    config: read,
    schema: { params: IdParams, querystring: InstituteQuery },
  }, async (req, reply) => {
    const scope = await scopeOf(db, req);
    const row = await db.one<{ file_name: string | null; mime_type: string | null; file_data: Buffer | null }>(sql`
      select file_name, mime_type, file_data from institute_resources
       where id = ${req.params.id} and institute_id = ${scope.instituteId}
         ${scope.batches ? sql`and (batch_id is null or batch_id = any(${scope.batches}::uuid[]))` : sql``}`);
    if (!row || !row.file_data) throw notFound('That file');
    reply
      .header('content-type', row.mime_type || 'application/octet-stream')
      .header('content-disposition', `inline; filename="${safeFileName(row.file_name || 'resource')}"`)
      .header('x-content-type-options', 'nosniff')
      .header('x-frame-options', 'SAMEORIGIN')
      .header('content-security-policy', "default-src 'none'; frame-ancestors 'self'; object-src 'self'")
      .header('cache-control', 'private, no-store');
    return reply.send(row.file_data);
  });

  app.delete('/teach/resources/:id', {
    config: write,
    schema: { params: IdParams, querystring: InstituteQuery },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const row = await db.one<{ id: string; batch_id: string | null; author_id: string | null; title: string }>(sql`
      select id, batch_id, author_id, title from institute_resources
       where id = ${req.params.id} and institute_id = ${scope.instituteId}`);
    if (!row) throw notFound('That resource');
    if (scope.batches && row.author_id !== who(req).user.id && !(row.batch_id && scope.batches.includes(row.batch_id))) {
      throw forbidden('Only staff with access to this batch or the owner can remove it.');
    }
    await db.run(sql`delete from institute_resources where id = ${row.id}`);
    await audit(db, req, { action: 'resource.deleted', instituteId: scope.instituteId, detail: { title: row.title } });
    return { deleted: true };
  });

  // --- Institute custom question bank ----------------------------------------

  app.post('/teach/question-bank', {
    config: write,
    bodyLimit: 2 * 1024 * 1024,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({
        questions: Type.Array(QuestionInput, { minItems: 1, maxItems: 200 }),
      }),
    },
  }, async (req, reply): Promise<{ questions: V.BankQuestionItem[] }> => {
    const scope = await scopeOf(db, req);
    const c = who(req);
    const authorName = c.member?.name || c.user.name || 'Your institute';
    const inserted: V.BankQuestionItem[] = [];
    for (const q of req.body.questions) {
      const text = block(q.text, 1_200);
      const opts = q.options.map((o) => line(o, 300));
      if (!text || opts.some((o) => !o)) throw invalid('Every question needs text and four options.', 'questions');
      if (new Set(opts.map((o) => o.toLowerCase())).size < 4) throw invalid('The four options for a question must be different.', 'questions');
      const imgUrl = q.imageUrl ? safeUrl(q.imageUrl) : null;
      const row = await db.one<BankRow>(sql`
        insert into institute_question_bank (institute_id, subject, topic, level, text, options, answer, solution, image_url, author_id, author_name)
        values (${scope.instituteId}, ${q.subject}, ${line(q.topic ?? '', 120)}, ${q.level ?? 2}, ${text}, ${json(opts)}, ${q.answer}, ${block(q.solution ?? '', 1_200)}, ${imgUrl}, ${c.user.id}, ${authorName})
        returning id, subject, topic, level, text, options, answer, solution, image_url, author_id, author_name, created_at`);
      inserted.push({
        id: row!.id, subject: row!.subject, topic: row!.topic, level: row!.level, text: row!.text,
        options: row!.options, answer: row!.answer, solution: row!.solution, imageUrl: row!.image_url ?? null, author: row!.author_name, createdAt: row!.created_at,
      });
    }
    await audit(db, req, { action: 'question_bank.added', instituteId: scope.instituteId, detail: { count: inserted.length } });
    reply.status(201);
    return { questions: inserted };
  });

  app.delete('/teach/question-bank/:id', {
    config: write,
    schema: { params: IdParams, querystring: InstituteQuery },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const row = await db.one<{ id: string; author_id: string | null }>(sql`
      select id, author_id from institute_question_bank
       where id = ${req.params.id} and institute_id = ${scope.instituteId}`);
    if (!row) throw notFound('That question');
    if (scope.batches && row.author_id !== who(req).user.id) {
      throw forbidden('Only the author or full-institute staff can remove this question.');
    }
    await db.run(sql`delete from institute_question_bank where id = ${row.id}`);
    await audit(db, req, { action: 'question_bank.deleted', instituteId: scope.instituteId });
    return { deleted: true };
  });
}
