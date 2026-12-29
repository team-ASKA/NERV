/**
 * What students were asked in real interviews and tests. The student writes it
 * down, the institute reads it, and a reviewer turns each question into one of
 * the bank, with the company and the date. A reviewer never sees whose it was.
 */

import { Type } from 'typebox';
import { audit, inScope, scopeOf, who } from '../access.js';
import { json, sql, type Db } from '../db/index.js';
import { conflict, invalid, notFound } from '../errors.js';
import { block, line } from '../lib/contact.js';
import { indiaDate, isDate } from '../lib/time.js';
import type { App, Services } from '../services.js';
import { alike } from '../../shared/alike.js';
import { companyById } from '../../shared/companies.js';
import { showBlanks } from '../../shared/form.js';
import { topicById } from '../../shared/learning.js';
import { newQuestionId } from '../../shared/questionBank.js';
import { DateText, IdParams, InstituteQuery, Maybe, Text } from './schemas.js';
import type * as V from '../../shared/views.js';

const STAGES = ['test', 'psychometric', 'interview', 'medical'] as const;
const OUTCOMES = ['waiting', 'next', 'selected', 'not_selected'] as const;
/** The oldest worth writing down, in days. */
const OLDEST = 730;
/** Reports by one student that are kept. Far above what anybody has. */
const MOST = 60;

interface FieldRow {
  id: string;
  user_id: string;
  institute_id: string | null;
  company: string;
  company_name: string;
  held_on: string;
  stage: (typeof STAGES)[number];
  outcome: (typeof OUTCOMES)[number];
  questions: V.FieldQuestion[];
  notes: string;
  status: 'new' | 'done';
  created_at: string;
}

const Body = {
  company: Text(40, 1), companyName: Maybe(Text(120)), heldOn: DateText, stage: Type.Union(STAGES.map((x) => Type.Literal(x))), outcome: Type.Union(OUTCOMES.map((x) => Type.Literal(x))),
  questions: Type.Array(Text(500), { maxItems: 40 }), notes: Text(2_000),
};

const nameOf = (r: Pick<FieldRow, 'company' | 'company_name'>): string => companyById(r.company)?.short ?? (r.company_name || 'Another company');
const view = (r: FieldRow): V.FieldReport => ({
  id: r.id, company: r.company, companyName: nameOf(r), heldOn: r.held_on, stage: r.stage, outcome: r.outcome, questions: r.questions.map((q) => q.text), notes: r.notes, read: r.status === 'done', at: r.created_at,
});

export function fieldRoutes(app: App, s: Services): void {
  const { db, content } = s;

  const check = (b: { company: string; companyName?: string; heldOn: string; questions: string[]; notes: string }) => {
    const known = companyById(b.company);
    if (!known && b.company !== 'other') throw invalid('Choose a company from the list, or choose Another company.', 'company');
    const name = known ? '' : line(b.companyName, 120);
    if (!known && !name) throw invalid('Write the name of the company.', 'companyName');
    if (!isDate(b.heldOn) || b.heldOn > indiaDate() || b.heldOn < indiaDate(Date.now() - OLDEST * 86_400_000)) throw invalid('Choose the day it took place. It cannot be in the future.', 'heldOn');
    const questions = [...new Set(b.questions.map((q) => line(q, 500)).filter((q) => q.length > 3))];
    const notes = block(b.notes, 2_000);
    if (!questions.length && !notes) throw invalid('Write down at least one question, or what it was like.', 'questions');
    return { name, questions, notes };
  };

  app.get('/field-reports', { config: { gate: 'account' } }, async (req): Promise<{ reports: V.FieldReport[] }> => ({
    reports: (await db.many<FieldRow>(sql`select * from field_reports where user_id = ${who(req).user.id} order by held_on desc, created_at desc limit ${MOST}`)).map(view),
  }));

  app.post('/field-reports', { config: { gate: 'learner' }, schema: { body: Type.Object(Body) } }, async (req, reply) => {
    const c = who(req);
    const b = req.body;
    const { name, questions, notes } = check(b);
    const have = await db.one<{ n: number }>(sql`select count(*)::int as n from field_reports where user_id = ${c.user.id}`);
    if (have!.n >= MOST) throw conflict('You have written down as many as we keep. Remove an old one first.');
    const row = await db.one<{ id: string }>(sql`insert into field_reports (user_id, institute_id, company, company_name, held_on, stage, outcome, questions, notes)
      values (${c.user.id}, ${c.member?.institute_id ?? null}, ${b.company}, ${name}, ${b.heldOn}, ${b.stage}, ${b.outcome}, ${json(questions.map((text) => ({ text, state: 'new' })))}, ${notes}) returning id`);
    reply.status(201);
    return { id: row!.id };
  });

  /** The outcome often comes weeks later. Questions already gone through by a reviewer keep their place. */
  app.patch('/field-reports/:id', { config: { gate: 'learner' }, schema: { params: IdParams, body: Type.Object(Body) } }, async (req) => {
    const b = req.body;
    const { name, questions, notes } = check(b);
    await db.tx(async (t) => {
      const r = await t.one<FieldRow>(sql`select * from field_reports where id = ${req.params.id} and user_id = ${who(req).user.id} for update`);
      if (!r) throw notFound('That report');
      const before = new Map(r.questions.map((q) => [q.text, q]));
      const next = questions.map((text) => before.get(text) ?? { text, state: 'new' as const });
      await t.run(sql`update field_reports set company = ${b.company}, company_name = ${name}, held_on = ${b.heldOn}, stage = ${b.stage}, outcome = ${b.outcome}, notes = ${notes}, questions = ${json(next)},
        status = ${next.some((q) => q.state === 'new') ? 'new' : r.status}, updated_at = now() where id = ${r.id}`);
    });
    return { saved: true };
  });

  app.delete('/field-reports/:id', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req) => {
    if (!(await db.run(sql`delete from field_reports where id = ${req.params.id} and user_id = ${who(req).user.id}`))) throw notFound('That report');
    return { deleted: true };
  });

  // --- the institute -----------------------------------------------------------

  app.get('/teach/field-reports', { config: { gate: 'staff', limit: 'staffRead' }, schema: { querystring: InstituteQuery } }, async (req): Promise<{ reports: V.TeachFieldReport[] }> => {
    const scope = await scopeOf(db, req);
    const rows = await db.many<FieldRow & { member_id: string; name: string; batch_id: string | null }>(sql`
      select f.*, m.id as member_id, m.name, m.batch_id from field_reports f join members m on m.user_id = f.user_id and m.institute_id = f.institute_id
       where m.role = 'student' and m.status <> 'left' and ${inScope(scope)} order by f.held_on desc, f.created_at desc limit 300`);
    return { reports: rows.map((r) => ({ ...view(r), student: { id: r.member_id, name: r.name }, batchId: r.batch_id })) };
  });

  // --- the reviewer ------------------------------------------------------------

  const read = { gate: 'reviewer', limit: 'staffRead' } as const;
  const write = { gate: 'reviewer', limit: 'staffWrite' } as const;

  app.get('/admin/field-reports', { config: read }, async (): Promise<{ reports: V.ReviewFieldReport[] }> => {
    const [rows, bank] = await Promise.all([
      db.many<FieldRow & { institute: string | null }>(sql`select f.*, i.name as institute from field_reports f left join institutes i on i.id = f.institute_id
        where f.status = 'new' order by f.created_at limit 100`),
      allQuestions(db),
    ]);
    return {
      reports: rows.map((r) => ({
        id: r.id, company: r.company, companyName: nameOf(r), heldOn: r.held_on, stage: r.stage, institute: r.institute, at: r.created_at,
        questions: r.questions.map((q, n) => ({
          n, text: q.text, state: q.state,
          like: q.state === 'new' ? alike(q.text, bank).map(({ id, text, status }) => ({ id, text, status })) : [],
        })),
      })),
    };
  });

  app.post('/admin/field-reports/:id/questions/:n', {
    config: write,
    schema: {
      params: Type.Object({ id: IdParams.properties.id, n: Type.Integer({ minimum: 0, maximum: 100 }) }),
      body: Type.Union([
        Type.Object({ action: Type.Literal('set_aside') }),
        Type.Object({ action: Type.Literal('same'), questionId: Text(120, 3) }),
        Type.Object({ action: Type.Literal('add'), topicId: Text(80, 3), text: Text(500, 8), key: Text(1_200), level: Type.Integer({ minimum: 1, maximum: 3 }) }),
      ]),
    },
  }, async (req, reply) => {
    const b = req.body;
    const out = await db.tx(async (t) => {
      const r = await t.one<FieldRow>(sql`select * from field_reports where id = ${req.params.id} for update`);
      const q = r?.questions[req.params.n];
      if (!r || !q) throw notFound('That question');
      if (q.state !== 'new') throw conflict('Somebody has gone through that question already. Reload to see it.');
      let questionId: string | null = null;
      if (b.action === 'add') {
        const topic = topicById(b.topicId);
        if (!topic) throw invalid('Choose a topic.', 'topicId');
        const text = line(b.text, 500);
        if (text.length < 8) throw invalid('Write the question.', 'text');
        questionId = newQuestionId(topic.id, text);
        if (await t.one(sql`select 1 as ok from questions where id = ${questionId}`)) throw conflict('That question is already in the bank. Choose it from the list instead.');
        await t.run(sql`insert into questions (id, topic_id, round, level, text, key, source) values (${questionId}, ${topic.id}, ${topic.round}, ${b.level}, ${text}, ${block(b.key, 1_200)}, 'reported')`);
      } else if (b.action === 'same') {
        questionId = b.questionId;
        if (!(await t.one(sql`select 1 as ok from questions where id = ${questionId}`))) throw notFound('That question');
      }
      if (questionId) {
        const company = companyById(r.company)?.id ?? null;
        await t.run(sql`update questions set seen_on = greatest(coalesce(seen_on, ${r.held_on}::date), ${r.held_on}::date),
          companies = case when ${company}::text is null or ${company}::text = any(companies) then companies else array_append(companies, ${company}::text) end, updated_at = now() where id = ${questionId}`);
      }
      const next = r.questions.map((x, i) => (i === req.params.n ? { ...x, state: questionId ? 'used' as const : 'set_aside' as const, ...(questionId ? { questionId } : {}) } : x));
      await t.run(sql`update field_reports set questions = ${json(next)}, status = ${next.some((x) => x.state === 'new') ? 'new' : 'done'}, updated_at = now() where id = ${r.id}`);
      await audit(t, req, { action: 'question.reported', detail: { how: b.action, ...(questionId ? { id: questionId } : {}), company: nameOf(r) } });
      return { questionId };
    });
    content.forget();
    if (b.action === 'add') reply.status(201);
    return out;
  });
}

const allQuestions = async (db: Db): Promise<Array<{ id: string; text: string; status: V.ReviewStatus }>> =>
  (await db.many<{ id: string; text: string; status: V.ReviewStatus }>(sql`select id, text, status from questions`)).map((q) => ({ ...q, text: showBlanks(q.text) }));
