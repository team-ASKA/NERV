/** Student-facing institute resources (ebooks, PDFs, question banks) and teacher-conducted custom tests. */

import { Type } from 'typebox';
import { who, type Caller } from '../access.js';
import { json, sql, type Db } from '../db/index.js';
import { conflict, invalid, notFound } from '../errors.js';
import type { App, Services } from '../services.js';
import { IdParams } from './schemas.js';
import { resourceView, safeFileName, type ResourceRow } from './teach/curriculum.js';
import type * as V from '../../shared/views.js';

const GRACE_MS = 10_000;

interface StudentTestRow {
  id: string;
  institute_id: string;
  batch_id: string | null;
  title: string;
  description: string;
  minutes: number;
  wrong: string | number;
  status: V.CustomTestStatus;
  due_on: string | null;
  proctored?: boolean;
  sections?: V.CustomTestSection[] | null;
  questions: V.CustomTestQuestion[];
  author_name: string;
  created_at: string;
}

interface AttemptRow {
  id: string;
  test_id: string;
  institute_id: string;
  user_id: string;
  answers: Array<number | null>;
  started_at: string;
  ends_at: string;
  finished_at: string | null;
  score: string | null;
  percent: number | null;
  right_count: number;
  wrong_count: number;
  blank_count: number;
  fair_play?: V.CbtFairPlay | null;
}

const AnswerChoice = Type.Unsafe<number | null>({ type: ['integer', 'null'], minimum: 0, maximum: 3 });

const FairPlayInput = Type.Object({
  tabSwitches: Type.Integer({ minimum: 0, maximum: 500 }),
  focusLosses: Type.Integer({ minimum: 0, maximum: 500 }),
  fullscreenExits: Type.Integer({ minimum: 0, maximum: 500 }),
});

function mergeFairPlay(prev: V.CbtFairPlay | null | undefined, next: V.CbtFairPlay | undefined): V.CbtFairPlay | null {
  if (!prev && !next) return null;
  return {
    tabSwitches: Math.max(prev?.tabSwitches ?? 0, next?.tabSwitches ?? 0),
    focusLosses: Math.max(prev?.focusLosses ?? 0, next?.focusLosses ?? 0),
    fullscreenExits: Math.max(prev?.fullscreenExits ?? 0, next?.fullscreenExits ?? 0),
  };
}

const isLate = (a: AttemptRow): boolean => !a.finished_at && Date.parse(a.ends_at) + GRACE_MS < Date.now();

function grade(questions: V.CustomTestQuestion[], answers: Array<number | null>, wrongPenalty: number) {
  let right = 0;
  let wrong = 0;
  let blank = 0;
  questions.forEach((q, i) => {
    const g = answers[i];
    if (g === null || g === undefined) blank++;
    else if (g === q.answer) right++;
    else wrong++;
  });
  const rawScore = Math.round((right - wrong * wrongPenalty) * 100) / 100;
  const percent = questions.length > 0 ? Math.max(0, Math.min(100, Math.round((rawScore / questions.length) * 100))) : 0;
  return { right, wrong, blank, score: rawScore, percent };
}

async function finishAttempt(db: Db, test: StudentTestRow, attempt: AttemptRow): Promise<AttemptRow> {
  if (attempt.finished_at) return attempt;
  const g = grade(test.questions, Array.isArray(attempt.answers) ? attempt.answers : [], Number(test.wrong));
  const endAt = new Date(Math.min(Date.now(), Date.parse(attempt.ends_at))).toISOString();
  const updated = await db.one<AttemptRow>(sql`
    update teacher_test_attempts
       set finished_at = ${endAt}, score = ${g.score}, percent = ${g.percent},
           right_count = ${g.right}, wrong_count = ${g.wrong}, blank_count = ${g.blank}
     where id = ${attempt.id} and finished_at is null
    returning *`);
  return updated ?? (await db.one<AttemptRow>(sql`select * from teacher_test_attempts where id = ${attempt.id}`))!;
}

export async function studentResourcesFor(db: Db, c: Caller): Promise<V.ResourceItem[]> {
  if (!c.member) return [];
  const rows = await db.many<ResourceRow>(sql`
    select r.id, r.institute_id, r.batch_id, b.name as batch_name, r.week, r.kind, r.subject, r.chapter, r.download_locked,
           r.title, r.description, r.url, r.file_name, r.mime_type, r.file_size, (r.file_data is not null) as has_file,
           (p.completed_at is not null) as completed,
           r.author_id, r.author_name, r.created_at
      from institute_resources r
      left join batches b on b.id = r.batch_id
      left join resource_progress p on p.resource_id = r.id and p.user_id = ${c.user.id}
     where r.institute_id = ${c.member.institute_id}
       and (r.batch_id is null or r.batch_id = ${c.member.batch_id})
     order by r.subject asc, r.chapter asc, r.week asc nulls last, r.created_at desc limit 250`);
  return rows.map(resourceView);
}

export async function studentTestsFor(db: Db, c: Caller): Promise<V.StudentCustomTest[]> {
  if (!c.member) return [];
  const rows = await db.many<StudentTestRow & {
    a_id: string | null; a_started: string | null; a_ends: string | null; a_finished: string | null;
    a_score: string | null; a_percent: number | null; a_right: number | null; a_wrong: number | null; a_blank: number | null;
  }>(sql`
    select t.*, a.id as a_id, a.started_at as a_started, a.ends_at as a_ends, a.finished_at as a_finished,
           a.score as a_score, a.percent as a_percent, a.right_count as a_right, a.wrong_count as a_wrong, a.blank_count as a_blank
      from teacher_tests t
      left join teacher_test_attempts a on a.test_id = t.id and a.user_id = ${c.user.id}
     where t.institute_id = ${c.member.institute_id}
       and (t.batch_id is null or t.batch_id = ${c.member.batch_id})
       and (t.status = 'live' or (t.status = 'closed' and a.id is not null))
     order by (t.status = 'live' and a.finished_at is null) desc, t.created_at desc limit 60`);

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    minutes: r.minutes,
    wrong: Number(r.wrong),
    status: r.status,
    dueOn: r.due_on,
    proctored: Boolean(r.proctored),
    sections: r.sections ?? null,
    questionCount: Array.isArray(r.questions) ? r.questions.length : 0,
    author: r.author_name,
    createdAt: r.created_at,
    attempt: r.a_id
      ? {
          id: r.a_id,
          startedAt: r.a_started!,
          endsAt: r.a_ends!,
          finishedAt: r.a_finished,
          score: r.a_score === null ? null : Number(r.a_score),
          percent: r.a_percent,
          rightCount: r.a_right ?? 0,
          wrongCount: r.a_wrong ?? 0,
          blankCount: r.a_blank ?? 0,
        }
      : null,
  }));
}

async function sessionView(db: Db, test: StudentTestRow, attempt: AttemptRow): Promise<V.StudentCustomTestSession> {
  const over = attempt.finished_at !== null;
  const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
  let standing: V.CohortStanding | null = null;
  if (over && attempt.percent !== null) {
    const rows = await db.many<{ percent: number }>(sql`
      select percent from teacher_test_attempts
       where test_id = ${test.id} and finished_at is not null and percent is not null`);
    if (rows.length > 0) {
      const scores = rows.map((r) => r.percent);
      const mine = attempt.percent;
      const higher = scores.filter((s) => s > mine).length;
      const lowerOrEq = scores.filter((s) => s <= mine).length;
      standing = {
        rank: higher + 1,
        total: scores.length,
        percentile: scores.length === 1 ? 100 : Math.round((lowerOrEq / scores.length) * 100),
        cohortAvg: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
        topScore: Math.max(...scores),
      };
    }
  }
  return {
    test: {
      id: test.id,
      title: test.title,
      description: test.description,
      minutes: test.minutes,
      wrong: Number(test.wrong),
      status: test.status,
      proctored: Boolean(test.proctored),
      sections: test.sections ?? null,
      author: test.author_name,
    },
    attempt: {
      id: attempt.id,
      startedAt: attempt.started_at,
      endsAt: attempt.ends_at,
      finishedAt: attempt.finished_at,
      score: attempt.score === null ? null : Number(attempt.score),
      percent: attempt.percent,
      rightCount: attempt.right_count,
      wrongCount: attempt.wrong_count,
      blankCount: attempt.blank_count,
      fairPlay: attempt.fair_play ?? null,
    },
    standing,
    now: new Date().toISOString(),
    questions: test.questions.map((q, n) => ({
      n,
      id: q.id,
      text: q.text,
      options: q.options,
      subject: q.subject,
      topic: q.topic,
      imageUrl: q.imageUrl ?? null,
      given: answers[n] ?? null,
      ...(over ? { right: q.answer, solution: q.solution } : {}),
    })),
  };
}

export function resourceAndCustomTestRoutes(app: App, s: Services): void {
  const { db } = s;
  const learner = { gate: 'learner', limit: 'read' } as const;

  app.get('/resources', { config: learner }, async (req): Promise<{ resources: V.ResourceItem[] }> => {
    return { resources: await studentResourcesFor(db, who(req)) };
  });

  app.get('/resources/:id/file', { config: learner, schema: { params: IdParams } }, async (req, reply) => {
    const c = who(req);
    if (!c.member || c.member.role !== 'student') throw notFound('That file');
    const row = await db.one<{ file_name: string | null; mime_type: string | null; file_data: Buffer | null; download_locked: boolean }>(sql`
      select file_name, mime_type, file_data, download_locked from institute_resources
       where id = ${req.params.id}
         and institute_id = ${c.member.institute_id}
         and (batch_id is null or batch_id = ${c.member.batch_id})`);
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

  app.post('/resources/:id/progress', {
    config: { gate: 'learner', limit: 'write' },
    schema: {
      params: IdParams,
      body: Type.Object({ completed: Type.Boolean() }),
    },
  }, async (req): Promise<{ completed: boolean }> => {
    const c = who(req);
    if (!c.member || c.member.role !== 'student') throw notFound('That resource');
    const row = await db.one<{ id: string }>(sql`
      select id from institute_resources
       where id = ${req.params.id}
         and institute_id = ${c.member.institute_id}
         and (batch_id is null or batch_id = ${c.member.batch_id})`);
    if (!row) throw notFound('That resource');
    if (req.body.completed) {
      await db.run(sql`
        insert into resource_progress (user_id, resource_id)
        values (${c.user.id}, ${row.id})
        on conflict (user_id, resource_id) do update set completed_at = now()`);
    } else {
      await db.run(sql`delete from resource_progress where user_id = ${c.user.id} and resource_id = ${row.id}`);
    }
    return { completed: req.body.completed };
  });

  app.get('/custom-tests', { config: learner }, async (req): Promise<{ tests: V.StudentCustomTest[] }> => {
    return { tests: await studentTestsFor(db, who(req)) };
  });

  const loadForStudent = async (c: Caller, testId: string): Promise<StudentTestRow> => {
    if (!c.member || c.member.role !== 'student') throw notFound('That test');
    const test = await db.one<StudentTestRow>(sql`
      select * from teacher_tests
       where id = ${testId}
         and institute_id = ${c.member.institute_id}
         and (batch_id is null or batch_id = ${c.member.batch_id})
         and status in ('live', 'closed')`);
    if (!test) throw notFound('That test');
    return test;
  };

  app.post('/custom-tests/:id/start', {
    config: { gate: 'learner', limit: 'testStart' },
    schema: { params: IdParams },
  }, async (req): Promise<V.StudentCustomTestSession> => {
    const c = who(req);
    const test = await loadForStudent(c, req.params.id);
    let attempt = await db.one<AttemptRow>(sql`select * from teacher_test_attempts where test_id = ${test.id} and user_id = ${c.user.id}`);
    if (!attempt) {
      if (test.status !== 'live') throw conflict('This test is closed.');
      const endsAt = new Date(Date.now() + test.minutes * 60_000).toISOString();
      attempt = (await db.one<AttemptRow>(sql`
        insert into teacher_test_attempts (test_id, institute_id, user_id, answers, ends_at)
        values (${test.id}, ${test.institute_id}, ${c.user.id}, ${json(test.questions.map(() => null))}, ${endsAt})
        on conflict (test_id, user_id) do update set test_id = excluded.test_id
        returning *`))!;
    } else if (isLate(attempt)) {
      attempt = await finishAttempt(db, test, attempt);
    }
    return sessionView(db, test, attempt);
  });

  app.put('/custom-tests/:id/answers', {
    config: { gate: 'learner', limit: 'testAnswer' },
    schema: {
      params: IdParams,
      body: Type.Object({
        answers: Type.Array(AnswerChoice, { maxItems: 200 }),
        fairPlay: Type.Optional(FairPlayInput),
      }),
    },
  }, async (req): Promise<{ saved: true; over: boolean }> => {
    const c = who(req);
    const test = await loadForStudent(c, req.params.id);
    const attempt = await db.one<AttemptRow>(sql`select * from teacher_test_attempts where test_id = ${test.id} and user_id = ${c.user.id}`);
    if (!attempt) throw notFound('That attempt');
    const mergedFp = mergeFairPlay(attempt.fair_play, req.body.fairPlay);
    if (attempt.finished_at || isLate(attempt)) {
      if (mergedFp && !attempt.finished_at) await db.run(sql`update teacher_test_attempts set fair_play = ${json(mergedFp)} where id = ${attempt.id}`);
      if (!attempt.finished_at) await finishAttempt(db, test, attempt);
      return { saved: true, over: true };
    }
    if (req.body.answers.length !== test.questions.length) throw invalid('Those answers do not match this test.', 'answers');
    await db.run(sql`update teacher_test_attempts set answers = ${json(req.body.answers)}, fair_play = ${mergedFp ? json(mergedFp) : null} where id = ${attempt.id}`);
    return { saved: true, over: false };
  });

  app.post('/custom-tests/:id/submit', {
    config: { gate: 'learner', limit: 'write' },
    schema: {
      params: IdParams,
      body: Type.Optional(Type.Object({
        answers: Type.Optional(Type.Array(AnswerChoice, { maxItems: 200 })),
        fairPlay: Type.Optional(FairPlayInput),
      })),
    },
  }, async (req): Promise<V.StudentCustomTestSession> => {
    const c = who(req);
    const test = await loadForStudent(c, req.params.id);
    let attempt = await db.one<AttemptRow>(sql`select * from teacher_test_attempts where test_id = ${test.id} and user_id = ${c.user.id}`);
    if (!attempt) throw notFound('That attempt');
    const mergedFp = mergeFairPlay(attempt.fair_play, req.body?.fairPlay);
    if (!attempt.finished_at) {
      const nextAns = req.body?.answers && req.body.answers.length === test.questions.length ? req.body.answers : attempt.answers;
      await db.run(sql`update teacher_test_attempts set answers = ${json(nextAns)}, fair_play = ${mergedFp ? json(mergedFp) : null} where id = ${attempt.id}`);
      attempt = { ...attempt, answers: nextAns, fair_play: mergedFp };
    }
    attempt = await finishAttempt(db, test, attempt);
    return sessionView(db, test, attempt);
  });

  app.get('/custom-tests/:id/result', {
    config: learner,
    schema: { params: IdParams },
  }, async (req): Promise<V.StudentCustomTestSession> => {
    const c = who(req);
    const test = await loadForStudent(c, req.params.id);
    let attempt = await db.one<AttemptRow>(sql`select * from teacher_test_attempts where test_id = ${test.id} and user_id = ${c.user.id}`);
    if (!attempt) throw notFound('That attempt');
    if (isLate(attempt)) attempt = await finishAttempt(db, test, attempt);
    return sessionView(db, test, attempt);
  });
}
