/** The questions of the written test, looked after by reviewers and administrators. The rules are those of the interview bank. */

import { randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { Type } from 'typebox';
import { audit, who } from '../../access.js';
import { json, join, sql } from '../../db/index.js';
import { conflict, invalid, notFound } from '../../errors.js';
import type { CetRow } from '../../learning/cet.js';
import { block, line } from '../../lib/contact.js';
import type { App, Services } from '../../services.js';
import { canFill } from '../../../shared/cet/engine.js';
import { PAPERS } from '../../../shared/cet/papers.js';
import { CET_TOPICS, cetTopic } from '../../../shared/cet/topics.js';
import { Maybe, Text } from '../schemas.js';
import type * as V from '../../../shared/views.js';

const Decision = Type.Union([Type.Literal('approved'), Type.Literal('rejected'), Type.Literal('draft')]);
const Level = Type.Integer({ minimum: 1, maximum: 3 });
const Options = Type.Array(Text(300), { minItems: 4, maxItems: 4 });
const Answer = Type.Integer({ minimum: 0, maximum: 3 });
const Fields = { topicId: Text(80, 3), level: Level, text: Text(1_000), options: Options, answer: Answer, solution: Text(1_500) };

/** What is wrong with it, or null. */
function fault(q: { topicId: string; text: string; options: string[] }): { message: string; field: string } | null {
  if (!cetTopic(q.topicId)) return { message: 'Choose a topic.', field: 'topicId' };
  if (q.text.length < 5) return { message: 'Write the question.', field: 'text' };
  if (q.options.some((o) => !o)) return { message: 'Write all four answers.', field: 'options' };
  if (new Set(q.options.map((o) => o.toLowerCase())).size < 4) return { message: 'Two of the answers are the same.', field: 'options' };
  return null;
}
const clean = <T extends { text: string; options: string[]; solution: string }>(q: T): T => ({ ...q, text: block(q.text, 1_000), options: q.options.map((o) => line(o, 300)), solution: block(q.solution, 1_500) });

export function cetBankRoutes(app: App, s: Services): void {
  const { db, cet } = s;
  const read = { gate: 'reviewer', limit: 'staffRead' } as const;
  const write = { gate: 'reviewer', limit: 'staffWrite' } as const;
  const me = (req: FastifyRequest) => who(req).user.id;
  const key = (q: { topicId: string; text: string; options: string[]; answer: number }) => `${q.text}|${q.options[q.answer]}`.toLowerCase().replace(/\s+/g, ' ');
  const existing = async () => new Set((await db.many<{ text: string; options: string[]; answer: number }>(sql`select text, options, answer from cet_questions`)).map((q) => key({ topicId: '', ...q })));
  const add = async (list: Array<{ topicId: string; level: number; text: string; options: string[]; answer: number; solution: string }>) => {
    const rows = list.map((q) => {
      const id = `${q.topicId}.p-${randomBytes(6).toString('hex')}`;
      return { id, topic_id: q.topicId, subject: cetTopic(q.topicId)!.subject, level: q.level, text: q.text, options: q.options, answer: q.answer, solution: q.solution };
    });
    await db.run(sql`insert into cet_questions (id, topic_id, subject, level, text, options, answer, solution, family, source)
      select x.id, x.topic_id, x.subject, x.level, x.text, x.options, x.answer, x.solution, x.id, 'person'
        from jsonb_to_recordset(${json(rows)}) as x(id text, topic_id text, subject text, level int, text text, options jsonb, answer int, solution text)`);
    cet.forget();
    return rows.map((r) => r.id);
  };

  app.get('/admin/cet', { config: read }, async (): Promise<V.CetBankView> => {
    const [rows, use] = await Promise.all([
      db.many<CetRow & { reviewed_at: string | null; reviewer: string | null }>(sql`select q.*, u.name as reviewer from cet_questions q left join users u on u.id = q.reviewed_by order by q.topic_id, q.level, q.id`),
      // A question nearly everyone gets wrong is often a wrong key.
      db.many<{ question_id: string; tried: number; percent: number }>(sql`select question_id, count(*)::int as tried, round(avg(case when last then 100 else 0 end))::int as percent from cet_met where last is not null group by question_id`),
    ]);
    const by = new Map(use.map((u) => [u.question_id, u]));
    const approved = rows.filter((q) => q.status === 'approved').map((q) => ({ id: q.id, topicId: q.topic_id, subject: q.subject, family: q.family }));
    return {
      topics: CET_TOPICS.map((t) => ({ id: t.id, name: t.name, subject: t.subject })),
      questions: rows.map((q) => ({
        id: q.id, topicId: q.topic_id, subject: q.subject, level: q.level, text: q.text, options: q.options, answer: q.answer, solution: q.solution, source: q.source, status: q.status, version: q.version,
        reviewedAt: q.reviewed_at, reviewer: q.reviewer, tried: by.get(q.id)?.tried ?? 0, percent: by.get(q.id)?.percent ?? null,
      })),
      missing: PAPERS.filter((p) => !canFill(approved, p.counts)).map((p) => p.name),
    };
  });

  app.post('/admin/cet', { config: write, schema: { body: Type.Object(Fields) } }, async (req, reply) => {
    const q = clean(req.body);
    const bad = fault(q);
    if (bad) throw invalid(bad.message, bad.field);
    if ((await existing()).has(key(q))) throw conflict('That question is already in the bank.');
    const [id] = await add([q]);
    await audit(db, req, { action: 'cet.created', detail: { id, topic: cetTopic(q.topicId)!.name } });
    reply.status(201);
    return { id };
  });

  /** An institute's own questions from a spreadsheet, read by the page. They come in as drafts. */
  app.post('/admin/cet/import', {
    config: { gate: 'reviewer', limit: 'bulk' },
    bodyLimit: 2 * 1024 * 1024,
    schema: { body: Type.Object({ rows: Type.Array(Type.Object(Fields), { minItems: 1, maxItems: 1_000 }), dryRun: Maybe(Type.Boolean()) }) },
  }, async (req): Promise<V.CetImport> => {
    const have = await existing();
    const good: Array<ReturnType<typeof clean<(typeof req.body.rows)[number]>>> = [];
    const skipped: V.CetImport['skipped'] = [];
    req.body.rows.forEach((raw, i) => {
      const q = clean(raw);
      const reason = fault(q)?.message ?? (have.has(key(q)) ? 'Already in the bank.' : null);
      if (reason) return void skipped.push({ row: i + 1, reason });
      have.add(key(q));
      good.push(q);
    });
    if (!req.body.dryRun && good.length) {
      await add(good);
      await audit(db, req, { action: 'cet.imported', detail: { count: good.length } });
    }
    return { added: good.length, skipped };
  });

  /** Many decisions at once. Ones that changed since they were read are skipped and counted. */
  app.post('/admin/cet/decide', {
    config: write,
    bodyLimit: 1024 * 1024,
    schema: { body: Type.Object({ status: Decision, items: Type.Array(Type.Object({ id: Text(160, 3), version: Type.Integer({ minimum: 1 }) }), { minItems: 1, maxItems: 2_000 }) }) },
  }, async (req) => {
    const { status, items } = req.body;
    const by = status === 'draft' ? null : me(req);
    const saved = await db.many<{ id: string }>(sql`
      update cet_questions q set status = ${status}, reviewed_by = ${by}, reviewed_at = ${by ? new Date().toISOString() : null}, updated_at = now()
        from jsonb_to_recordset(${json(items)}) as v(id text, version int) where q.id = v.id and q.version = v.version returning q.id`);
    await audit(db, req, { action: `cet.${status}`, detail: { count: saved.length, ids: saved.map((x) => x.id).slice(0, 100) } });
    cet.forget();
    return { saved: saved.length, skipped: items.length - saved.length };
  });

  app.patch('/admin/cet/:questionId', {
    config: write,
    schema: {
      params: Type.Object({ questionId: Text(160, 3) }),
      body: Type.Object({ version: Type.Integer({ minimum: 1 }), level: Maybe(Level), text: Maybe(Text(1_000)), options: Maybe(Options), answer: Maybe(Answer), solution: Maybe(Text(1_500)), status: Maybe(Decision) }),
    },
  }, async (req) => {
    const b = req.body;
    const out = await db.tx(async (t) => {
      const old = await t.one<CetRow>(sql`select * from cet_questions where id = ${req.params.questionId} for update`);
      if (!old) throw notFound('That question');
      if (old.version !== b.version) throw conflict('Someone changed that question while you were reading it. Reload to see the new wording.');
      const q = clean({ topicId: old.topic_id, text: b.text ?? old.text, options: b.options ?? old.options, solution: b.solution ?? old.solution });
      const level = b.level ?? old.level;
      const answer = b.answer ?? old.answer;
      const bad = fault(q);
      if (bad) throw invalid(bad.message, bad.field);
      const edited = q.text !== old.text || q.options.join('\n') !== old.options.join('\n') || q.solution !== old.solution || level !== old.level || answer !== old.answer;
      const status = b.status ?? (edited ? 'draft' : old.status);
      if (edited)
        await t.run(sql`insert into content_history (kind, item_id, version, data, changed_by) values ('cet', ${old.id}, ${old.version},
          ${json({ text: old.text, options: old.options, answer: old.answer, solution: old.solution, level: old.level, status: old.status })}, ${me(req)})`);
      const version = edited ? old.version + 1 : old.version;
      const decided = status !== 'draft';
      await t.run(sql`update cet_questions set ${join([
        sql`text = ${q.text}`, sql`options = ${json(q.options)}`, sql`answer = ${answer}`, sql`solution = ${q.solution}`, sql`level = ${level}`, sql`status = ${status}`, sql`version = ${version}`,
        sql`reviewed_by = ${decided ? me(req) : null}`, sql`reviewed_at = ${decided ? new Date().toISOString() : null}`, sql`updated_at = now()`,
      ])} where id = ${old.id}`);
      await audit(t, req, { action: edited ? 'cet.edited' : `cet.${status}`, detail: { id: old.id, status } });
      return { version, status };
    });
    cet.forget();
    return out;
  });
}
