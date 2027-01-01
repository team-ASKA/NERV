/** Teacher custom tests: create from CET + institute banks or custom questions, conduct (go live / close), and review student attempts. */

import { randomUUID } from 'node:crypto';
import { Type } from 'typebox';
import { audit, batchIn, scopeOf, who, type Scope } from '../../access.js';
import { json, sql, type Db } from '../../db/index.js';
import { forbidden, invalid, notFound } from '../../errors.js';
import { block, line } from '../../lib/contact.js';
import { indiaDate, isDate } from '../../lib/time.js';
import type { App, Services } from '../../services.js';
import { SUBJECTS, type Subject } from '../../../shared/cet/papers.js';
import { shuffle } from '../../../shared/cet/engine.js';
import { cetTopic } from '../../../shared/cet/topics.js';
import { DateText, IdParams, InstituteQuery, Maybe, Text, Uuid } from '../schemas.js';
import type * as V from '../../../shared/views.js';

const CustomQuestionInput = Type.Object({
  id: Maybe(Text(80, 1)),
  text: Text(1_200, 4),
  options: Type.Array(Text(300, 1), { minItems: 4, maxItems: 4 }),
  answer: Type.Integer({ minimum: 0, maximum: 3 }),
  solution: Maybe(Text(1_200)),
  subject: Maybe(Text(40)),
  topic: Maybe(Text(120)),
  imageUrl: Maybe(Type.Union([Text(600), Type.Null()])),
  sourceId: Maybe(Text(120)),
});

const SectionInput = Type.Object({
  subject: Text(40, 1),
  minutes: Type.Integer({ minimum: 1, maximum: 180 }),
});

const StatusSchema = Type.Union([Type.Literal('draft'), Type.Literal('live'), Type.Literal('closed')]);

interface TestRow {
  id: string;
  institute_id: string;
  batch_id: string | null;
  batch_name?: string | null;
  title: string;
  description: string;
  minutes: number;
  wrong: string | number;
  status: V.CustomTestStatus;
  due_on: string | null;
  proctored?: boolean;
  sections?: V.CustomTestSection[] | null;
  questions: V.CustomTestQuestion[];
  author_id: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
  attempts?: number;
  submitted?: number;
  avg_percent?: number | null;
}

const summaryView = (t: TestRow): V.TeacherTestSummary => ({
  id: t.id,
  title: t.title,
  description: t.description,
  batchId: t.batch_id,
  batchName: t.batch_name ?? null,
  minutes: t.minutes,
  wrong: Number(t.wrong),
  status: t.status,
  dueOn: t.due_on,
  proctored: Boolean(t.proctored),
  sections: t.sections ?? null,
  questionCount: Array.isArray(t.questions) ? t.questions.length : 0,
  author: t.author_name,
  createdAt: t.created_at,
  updatedAt: t.updated_at,
  attempts: t.attempts ?? 0,
  submitted: t.submitted ?? 0,
  avgPercent: t.avg_percent ?? null,
});

function sanitizeQuestions(raw: Array<{ id?: string; text: string; options: string[]; answer: number; solution?: string; subject?: string; topic?: string; imageUrl?: string | null; sourceId?: string }>): V.CustomTestQuestion[] {
  if (!raw.length) throw invalid('Add at least one question to the test.', 'questions');
  return raw.map((q) => {
    const text = block(q.text, 1_200);
    const options = q.options.map((o) => line(o, 300));
    if (!text || options.length !== 4 || options.some((o) => !o)) throw invalid('Every question needs text and four options.', 'questions');
    if (new Set(options.map((o) => o.toLowerCase())).size < 4) throw invalid('Options in a question must be distinct.', 'questions');
    return {
      id: line(q.id ?? '', 80) || randomUUID(),
      text,
      options: options as [string, string, string, string],
      answer: q.answer as 0 | 1 | 2 | 3,
      solution: block(q.solution ?? '', 1_200),
      ...(q.subject ? { subject: line(q.subject, 40) } : {}),
      ...(q.topic ? { topic: line(q.topic, 120) } : {}),
      ...(q.imageUrl ? { imageUrl: line(q.imageUrl, 600) } : {}),
      ...(q.sourceId ? { sourceId: line(q.sourceId, 120) } : {}),
    };
  });
}

async function findTest(db: Db, scope: Scope, id: string): Promise<TestRow> {
  const row = await db.one<TestRow>(sql`
    select t.*, b.name as batch_name,
           (select count(*)::int from teacher_test_attempts a where a.test_id = t.id) as attempts,
           (select count(*)::int from teacher_test_attempts a where a.test_id = t.id and a.finished_at is not null) as submitted,
           (select round(avg(a.percent))::int from teacher_test_attempts a where a.test_id = t.id and a.finished_at is not null) as avg_percent
      from teacher_tests t left join batches b on b.id = t.batch_id
     where t.id = ${id} and t.institute_id = ${scope.instituteId}
       ${scope.batches ? sql`and (t.batch_id is null or t.batch_id = any(${scope.batches}::uuid[]))` : sql``}`);
  if (!row) throw notFound('That test');
  return row;
}

function mayModify(scope: Scope, row: TestRow, userId: string): void {
  if (scope.batches && row.author_id !== userId && !(row.batch_id && scope.batches.includes(row.batch_id))) {
    throw forbidden('Only staff with access to this batch or the owner can change this test.');
  }
}

export function teachCustomTestRoutes(app: App, s: Services): void {
  const { db } = s;
  const read = { gate: 'staff', limit: 'staffRead' } as const;
  const write = { gate: 'staff', limit: 'staffWrite' } as const;

  app.get('/teach/custom-tests', {
    config: read,
    schema: { querystring: Type.Object({ institute: Maybe(Uuid), batch: Maybe(Uuid) }) },
  }, async (req): Promise<{ tests: V.TeacherTestSummary[] }> => {
    const scope = await scopeOf(db, req);
    if (req.query.batch) await batchIn(db, scope, req.query.batch);
    const rows = await db.many<TestRow>(sql`
      select t.*, b.name as batch_name,
             (select count(*)::int from teacher_test_attempts a where a.test_id = t.id) as attempts,
             (select count(*)::int from teacher_test_attempts a where a.test_id = t.id and a.finished_at is not null) as submitted,
             (select round(avg(a.percent))::int from teacher_test_attempts a where a.test_id = t.id and a.finished_at is not null) as avg_percent
        from teacher_tests t left join batches b on b.id = t.batch_id
       where t.institute_id = ${scope.instituteId}
         ${req.query.batch ? sql`and (t.batch_id is null or t.batch_id = ${req.query.batch})` : sql``}
         ${scope.batches ? sql`and (t.batch_id is null or t.batch_id = any(${scope.batches}::uuid[]))` : sql``}
       order by case t.status when 'live' then 0 when 'draft' then 1 else 2 end, t.updated_at desc limit 100`);
    return { tests: rows.map(summaryView) };
  });

  /** Browse/search the combined question pool (built-in IMU-CET bank + institute custom bank). */
  app.get('/teach/custom-tests/pool', {
    config: read,
    schema: {
      querystring: Type.Object({
        institute: Maybe(Uuid),
        subject: Maybe(Text(30)),
        search: Maybe(Text(100)),
        limit: Maybe(Type.Integer({ minimum: 1, maximum: 200 })),
      }),
    },
  }, async (req): Promise<{ questions: V.PoolQuestionItem[] }> => {
    const scope = await scopeOf(db, req);
    const subj = req.query.subject?.trim().toLowerCase() || '';
    const q = req.query.search?.trim().toLowerCase() || '';
    const max = req.query.limit ?? 80;
    const [instRows, cetRows] = await Promise.all([
      db.many<{ id: string; subject: string; topic: string; level: number; text: string; options: [string, string, string, string]; answer: 0 | 1 | 2 | 3; solution: string; image_url: string | null }>(sql`
        select id, subject, topic, level, text, options, answer, solution, image_url
          from institute_question_bank
         where institute_id = ${scope.instituteId}
           ${subj ? sql`and subject = ${subj}` : sql``}
         order by created_at desc limit 120`),
      db.many<{ id: string; topic_id: string; subject: string; level: number; text: string; options: [string, string, string, string]; answer: 0 | 1 | 2 | 3; solution: string }>(sql`
        select id, topic_id, subject, level, text, options, answer, solution
          from cet_questions
         where status in ('approved', 'draft')
           ${subj ? sql`and subject = ${subj}` : sql``}
         order by status = 'approved' desc, id limit 250`),
    ]);
    const pool: V.PoolQuestionItem[] = [
      ...instRows.map((r) => ({ id: r.id, source: 'institute' as const, subject: r.subject, topic: r.topic || r.subject, level: r.level, text: r.text, options: r.options, answer: r.answer, solution: r.solution, imageUrl: r.image_url ?? null })),
      ...cetRows.map((r) => ({ id: r.id, source: 'cet' as const, subject: r.subject, topic: cetTopic(r.topic_id)?.name ?? r.topic_id, level: r.level, text: r.text, options: r.options, answer: r.answer, solution: r.solution, imageUrl: null })),
    ];
    const filtered = q ? pool.filter((x) => x.text.toLowerCase().includes(q) || x.topic.toLowerCase().includes(q) || x.subject.toLowerCase().includes(q)) : pool;
    return { questions: filtered.slice(0, max) };
  });

  app.post('/teach/custom-tests', {
    config: write,
    schema: {
      querystring: InstituteQuery,
      body: Type.Object({
        title: Text(180, 1),
        description: Maybe(Text(1_500)),
        batchId: Maybe(Type.Union([Uuid, Type.Null()])),
        minutes: Type.Integer({ minimum: 5, maximum: 240 }),
        wrong: Maybe(Type.Number({ minimum: 0, maximum: 1 })),
        status: Maybe(StatusSchema),
        dueOn: Maybe(Type.Union([DateText, Type.Null()])),
        proctored: Maybe(Type.Boolean()),
        sections: Maybe(Type.Union([Type.Array(SectionInput, { maxItems: 8 }), Type.Null()])),
        questions: Maybe(Type.Array(CustomQuestionInput, { maxItems: 200 })),
        /** Optional auto-draw from CET bank by subject counts, e.g. { physics: 5, maths: 5 }. */
        autoDraw: Maybe(Type.Record(Type.String(), Type.Integer({ minimum: 0, maximum: 60 }))),
      }),
    },
  }, async (req, reply): Promise<{ test: V.TeacherTestSummary }> => {
    const scope = await scopeOf(db, req);
    const b = req.body;
    if (b.batchId) await batchIn(db, scope, b.batchId);
    else if (scope.batches) throw forbidden('Choose one of your batches.');
    const title = line(b.title, 180);
    if (!title) throw invalid('Write a title for this test.', 'title');
    if (b.dueOn && (!isDate(b.dueOn) || b.dueOn < indiaDate())) throw invalid('Choose a due date from today on.', 'dueOn');

    const combined: V.CustomTestQuestion[] = b.questions?.length ? sanitizeQuestions(b.questions) : [];
    if (b.autoDraw) {
      const used = new Set(combined.map((x) => x.sourceId).filter(Boolean));
      for (const [subj, count] of Object.entries(b.autoDraw)) {
        if (!count || count <= 0) continue;
        if (!(SUBJECTS as readonly string[]).includes(subj)) continue;
        const drawn = await db.many<{ id: string; topic_id: string; subject: Subject; text: string; options: [string, string, string, string]; answer: 0 | 1 | 2 | 3; solution: string }>(sql`
          select id, topic_id, subject, text, options, answer, solution
            from cet_questions
           where subject = ${subj} and status in ('approved', 'draft')
           order by random() limit ${count + used.size}`);
        let added = 0;
        for (const r of drawn) {
          if (added >= count || used.has(r.id)) continue;
          used.add(r.id);
          const order = shuffle([0, 1, 2, 3]);
          combined.push({
            id: randomUUID(),
            text: r.text,
            options: order.map((idx) => r.options[idx]!) as [string, string, string, string],
            answer: order.indexOf(r.answer) as 0 | 1 | 2 | 3,
            solution: r.solution,
            subject: r.subject,
            topic: cetTopic(r.topic_id)?.name ?? r.topic_id,
            sourceId: r.id,
          });
          added++;
        }
      }
    }
    if (!combined.length) throw invalid('Add at least one question, or pick counts to draw from the bank.', 'questions');
    if (combined.length > 200) throw invalid('A test can have at most 200 questions.', 'questions');

    const c = who(req);
    const authorName = c.member?.name || c.user.name || 'Your institute';
    const row = await db.one<TestRow>(sql`
      insert into teacher_tests (
        institute_id, batch_id, title, description, minutes, wrong, status, due_on, proctored, sections, questions, author_id, author_name
      ) values (
        ${scope.instituteId}, ${b.batchId ?? null}, ${title}, ${block(b.description ?? '', 1_500)}, ${b.minutes},
        ${b.wrong ?? 0.25}, ${b.status ?? 'draft'}, ${b.dueOn ?? null}, ${Boolean(b.proctored)}, ${b.sections ? json(b.sections) : null}, ${json(combined)}, ${c.user.id}, ${authorName}
      ) returning *`);
    await audit(db, req, { action: 'custom_test.created', instituteId: scope.instituteId, detail: { title, questions: combined.length, status: row!.status } });
    reply.status(201);
    return { test: summaryView(row!) };
  });

  app.get('/teach/custom-tests/:id', {
    config: read,
    schema: { params: IdParams, querystring: InstituteQuery },
  }, async (req): Promise<V.TeacherTestDetail> => {
    const scope = await scopeOf(db, req);
    const row = await findTest(db, scope, req.params.id);
    const attempts = await db.many<{
      id: string; user_id: string; member_id: string | null; name: string; answers: Array<number | null>;
      started_at: string; finished_at: string | null; score: string | null; percent: number | null;
      right_count: number; wrong_count: number; blank_count: number; fair_play: V.CbtFairPlay | null;
    }>(sql`
      select a.id, a.user_id, m.id as member_id, coalesce(m.name, u.name) as name, a.answers,
             a.started_at, a.finished_at, a.score, a.percent, a.right_count, a.wrong_count, a.blank_count, a.fair_play
        from teacher_test_attempts a
        join users u on u.id = a.user_id
        left join members m on m.user_id = a.user_id and m.institute_id = a.institute_id and m.status <> 'left'
       where a.test_id = ${row.id}
       order by a.finished_at is null, a.percent desc nulls last, lower(coalesce(m.name, u.name))`);

    const finished = attempts.filter((a) => a.finished_at !== null);
    const finishedPercents = finished.map((a) => a.percent ?? 0);
    const questionStats = row.questions.map((q, idx) => {
      let rightCount = 0;
      let wrongCount = 0;
      let blankCount = 0;
      for (const a of finished) {
        const g = Array.isArray(a.answers) ? a.answers[idx] : null;
        if (g === null || g === undefined) blankCount++;
        else if (g === q.answer) rightCount++;
        else wrongCount++;
      }
      const tried = rightCount + wrongCount;
      return {
        id: q.id,
        text: q.text,
        subject: q.subject || 'general',
        rightCount,
        wrongCount,
        blankCount,
        accuracy: tried > 0 ? Math.round((rightCount / tried) * 100) : null,
      };
    });

    return {
      test: { ...summaryView(row), questions: row.questions },
      attempts: attempts.map((a) => {
        const done = a.finished_at !== null && a.percent !== null;
        const rank = done ? finishedPercents.filter((p) => p > a.percent!).length + 1 : null;
        const percentile = done
          ? finishedPercents.length === 1
            ? 100
            : Math.round((finishedPercents.filter((p) => p <= a.percent!).length / finishedPercents.length) * 100)
          : null;
        return {
          id: a.id,
          userId: a.user_id,
          memberId: a.member_id,
          name: a.name,
          startedAt: a.started_at,
          finishedAt: a.finished_at,
          score: a.score === null ? null : Number(a.score),
          percent: a.percent,
          rightCount: a.right_count,
          wrongCount: a.wrong_count,
          blankCount: a.blank_count,
          rank,
          percentile,
          fairPlay: a.fair_play ?? null,
        };
      }),
      questionStats,
    };
  });

  app.patch('/teach/custom-tests/:id', {
    config: write,
    schema: {
      params: IdParams,
      querystring: InstituteQuery,
      body: Type.Object({
        title: Maybe(Text(180, 1)),
        description: Maybe(Text(1_500)),
        batchId: Maybe(Type.Union([Uuid, Type.Null()])),
        minutes: Maybe(Type.Integer({ minimum: 5, maximum: 240 })),
        wrong: Maybe(Type.Number({ minimum: 0, maximum: 1 })),
        status: Maybe(StatusSchema),
        dueOn: Maybe(Type.Union([DateText, Type.Null()])),
        proctored: Maybe(Type.Boolean()),
        sections: Maybe(Type.Union([Type.Array(SectionInput, { maxItems: 8 }), Type.Null()])),
        questions: Maybe(Type.Array(CustomQuestionInput, { minItems: 1, maxItems: 200 })),
      }),
    },
  }, async (req): Promise<{ test: V.TeacherTestSummary }> => {
    const scope = await scopeOf(db, req);
    const row = await findTest(db, scope, req.params.id);
    mayModify(scope, row, who(req).user.id);
    const b = req.body;
    if (b.batchId !== undefined) {
      if (b.batchId) await batchIn(db, scope, b.batchId);
      else if (scope.batches) throw forbidden('Choose one of your batches.');
    }
    if (b.dueOn && !isDate(b.dueOn)) throw invalid('Choose a valid date.', 'dueOn');
    const questions = b.questions ? sanitizeQuestions(b.questions) : row.questions;
    const title = b.title === undefined ? row.title : line(b.title, 180) || row.title;
    const description = b.description === undefined ? row.description : block(b.description, 1_500);
    const updated = await db.one<TestRow>(sql`
      update teacher_tests
         set title = ${title},
             description = ${description},
             batch_id = ${b.batchId === undefined ? row.batch_id : b.batchId},
             minutes = ${b.minutes ?? row.minutes},
             wrong = ${b.wrong ?? Number(row.wrong)},
             status = ${b.status ?? row.status},
             due_on = ${b.dueOn === undefined ? row.due_on : b.dueOn},
             proctored = ${b.proctored === undefined ? Boolean(row.proctored) : b.proctored},
             sections = ${b.sections === undefined ? (row.sections ? json(row.sections) : null) : (b.sections ? json(b.sections) : null)},
             questions = ${json(questions)},
             updated_at = now()
       where id = ${row.id}
      returning *`);
    await audit(db, req, { action: 'custom_test.updated', instituteId: scope.instituteId, detail: { title, status: updated!.status } });
    return { test: summaryView({ ...updated!, batch_name: row.batch_name, attempts: row.attempts, submitted: row.submitted, avg_percent: row.avg_percent }) };
  });

  app.delete('/teach/custom-tests/:id', {
    config: write,
    schema: { params: IdParams, querystring: InstituteQuery },
  }, async (req) => {
    const scope = await scopeOf(db, req);
    const row = await findTest(db, scope, req.params.id);
    mayModify(scope, row, who(req).user.id);
    await db.run(sql`delete from teacher_tests where id = ${row.id}`);
    await audit(db, req, { action: 'custom_test.deleted', instituteId: scope.instituteId, detail: { title: row.title } });
    return { deleted: true };
  });
}
