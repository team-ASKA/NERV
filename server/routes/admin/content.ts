/**
 * The question bank and the lessons, looked after by reviewers and
 * administrators. Every change names the version the person saw, so nobody can
 * approve wording they have not read, and every version is kept.
 */

import type { FastifyRequest } from 'fastify';
import { Type } from 'typebox';
import { audit, who } from '../../access.js';
import { json, join, sql, type Db } from '../../db/index.js';
import { conflict, invalid, notFound } from '../../errors.js';
import type { LessonRow, QuestionRow } from '../../learning/content.js';
import { enqueue } from '../../jobs/queue.js';
import { block, line } from '../../lib/contact.js';
import type { App, Services } from '../../services.js';
import { TOPICS, topicById } from '../../../shared/learning.js';
import { cleanLesson } from '../../../shared/lessons.js';
import { newQuestionId } from '../../../shared/questionBank.js';
import { Maybe, Text } from '../schemas.js';
import { TopicParams } from '../learn.js';
import type * as V from '../../../shared/views.js';

const Decision = Type.Union([Type.Literal('approved'), Type.Literal('rejected'), Type.Literal('draft')]);
const Level = Type.Integer({ minimum: 1, maximum: 3 });
const QuestionParams = Type.Object({ questionId: Text(120, 3) });

interface Draft {
  text: string;
  key: string;
  level: number;
}

export function parseDrafts(raw: unknown): Draft[] | null {
  const list = (raw as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list)) return null;
  const t = (v: unknown, max: number) => (typeof v === 'string' ? line(v.replace(/\s*[\u2014\u2013]\s*/g, ', '), max) : '');
  const out = (list as Array<Record<string, unknown>>)
    .map((q) => ({ text: t(q?.text, 500), key: t(q?.key, 1_200), level: [1, 2, 3].includes(q?.level as number) ? (q.level as number) : 2 }))
    .filter((q) => q.text.length > 12 && q.key.length > 12);
  return out.length ? out : null;
}

const keep = (t: Db, kind: 'question' | 'lesson', id: string, version: number, data: unknown, by: string | null) =>
  t.run(sql`insert into content_history (kind, item_id, version, data, changed_by) values (${kind}, ${id}, ${version}, ${json(data)}, ${by})`);

const history = async (db: Db, kind: 'question' | 'lesson', id: string) =>
  (await db.many<{ version: number; data: unknown; changed_at: string; name: string | null }>(sql`
    select h.version, h.data, h.changed_at, u.name from content_history h left join users u on u.id = h.changed_by
     where h.kind = ${kind} and h.item_id = ${id} order by h.changed_at desc limit 50`)).map((h) => ({ version: h.version, data: h.data, at: h.changed_at, by: h.name }));

export function contentRoutes(app: App, s: Services): void {
  const { db, content, model, jobs, clips, speech } = s;
  const read = { gate: 'reviewer', limit: 'staffRead' } as const;
  const write = { gate: 'reviewer', limit: 'staffWrite' } as const;
  const me = (req: FastifyRequest) => who(req).user.id;

  /** An approved question is recorded at once, so the first student to hear it does not wait. One with a blank is different for everybody. */
  const record = (all: string[]) => {
    const texts = all.filter((t) => !t.includes('{'));
    if (speech.ready && texts.length) void clips.prepare(texts).catch((err: Error) => s.log.warn({ err }, 'could not record questions'));
  };

  // --- questions ---------------------------------------------------------------

  app.get('/admin/questions', { config: read }, async (): Promise<V.BankView> => {
    const [rows, use] = await Promise.all([
      db.many<QuestionRow & { reviewer: string | null }>(sql`select q.*, u.name as reviewer from questions q left join users u on u.id = q.reviewed_by order by q.topic_id, q.level, q.id`),
      // How students do on each question. A very low average often means unclear wording.
      db.many<{ question_id: string; asked: number; percent: number | null }>(sql`
        select question_id, count(*)::int as asked, round(avg(mark) * 25)::int as percent from answer_marks where question_id is not null and mark is not null group by question_id`),
    ]);
    const by = new Map(use.map((u) => [u.question_id, u]));
    return {
      topics: TOPICS.map((t) => ({ id: t.id, name: t.name, round: t.round, safety: t.safety, departments: t.topic.departments ?? null })),
      questions: rows.map((q) => ({
        id: q.id, topicId: q.topic_id, round: q.round, level: q.level, text: q.text, key: q.key, source: q.source, companies: q.companies, seenOn: q.seen_on, status: q.status, version: q.version,
        reviewedAt: q.reviewed_at, reviewer: q.reviewer, asked: by.get(q.id)?.asked ?? 0, percent: by.get(q.id)?.percent ?? null,
      })),
    };
  });

  app.post('/admin/questions', { config: write, schema: { body: Type.Object({ topicId: Text(80, 3), level: Level, text: Text(500, 8), key: Text(1_200) }) } }, async (req, reply) => {
    const topic = topicById(req.body.topicId);
    if (!topic) throw invalid('Choose a topic.', 'topicId');
    const text = line(req.body.text, 500);
    if (text.length < 8) throw invalid('Write the question.', 'text');
    const id = newQuestionId(topic.id, text);
    if (await db.one(sql`select 1 as ok from questions where id = ${id}`)) throw conflict('That question is already in the bank.');
    await db.run(sql`insert into questions (id, topic_id, round, level, text, key, source) values (${id}, ${topic.id}, ${topic.round}, ${req.body.level}, ${text}, ${block(req.body.key, 1_200)}, 'person')`);
    await audit(db, req, { action: 'question.created', detail: { id, topic: topic.name } });
    content.forget();
    reply.status(201);
    return { id };
  });

  /** Many decisions at once. Ones that changed since they were read are skipped and counted. */
  app.post('/admin/questions/decide', {
    config: write,
    schema: { body: Type.Object({ status: Decision, items: Type.Array(Type.Object({ id: Text(120, 3), version: Type.Integer({ minimum: 1 }) }), { minItems: 1, maxItems: 500 }) }) },
  }, async (req) => {
    const { status, items } = req.body;
    const by = status === 'draft' ? null : me(req);
    const saved = await db.many<{ id: string; text: string }>(sql`
      update questions q set status = ${status}, reviewed_by = ${by}, reviewed_at = ${by ? new Date().toISOString() : null}, updated_at = now()
        from (values ${join(items.map((i) => sql`(${i.id}::text, ${i.version}::int)`))}) as v(id, version)
       where q.id = v.id and q.version = v.version ${status === 'approved' ? sql`and length(trim(q.key)) > 0` : sql``} returning q.id, q.text`);
    await audit(db, req, { action: `question.${status}`, detail: { count: saved.length, ids: saved.map((x) => x.id).slice(0, 100) } });
    content.forget();
    if (status === 'approved') record(saved.map((x) => x.text));
    return { saved: saved.length, skipped: items.length - saved.length };
  });

  app.patch('/admin/questions/:questionId', {
    config: write,
    schema: { params: QuestionParams, body: Type.Object({ version: Type.Integer({ minimum: 1 }), text: Maybe(Text(500)), key: Maybe(Text(1_200)), level: Maybe(Level), status: Maybe(Decision) }) },
  }, async (req) => {
    const b = req.body;
    const out = await db.tx(async (t) => {
      const q = await t.one<QuestionRow>(sql`select * from questions where id = ${req.params.questionId} for update`);
      if (!q) throw notFound('That question');
      if (q.version !== b.version) throw conflict('Someone changed that question while you were reading it. Reload to see the new wording.');
      const text = b.text === undefined ? q.text : line(b.text, 500);
      const key = b.key === undefined ? q.key : block(b.key, 1_200);
      const level = b.level ?? q.level;
      if (text.length < 8) throw invalid('The question is too short.', 'text');
      const edited = text !== q.text || key !== q.key || level !== q.level;
      // An edit without a decision goes back to draft: what was approved is not what is there now.
      const status = b.status ?? (edited ? 'draft' : q.status);
      if (status === 'approved' && !key.trim()) throw invalid('Add marking points before approving. Answers are marked against them.', 'key');
      if (edited) await keep(t, 'question', q.id, q.version, { text: q.text, key: q.key, level: q.level, status: q.status }, me(req));
      const version = edited ? q.version + 1 : q.version;
      await t.run(sql`update questions set text = ${text}, key = ${key}, level = ${level}, status = ${status}, version = ${version},
        reviewed_by = ${status === 'draft' ? null : me(req)}, reviewed_at = ${status === 'draft' ? null : new Date().toISOString()}, updated_at = now() where id = ${q.id}`);
      await audit(t, req, { action: edited ? 'question.edited' : `question.${status}`, detail: { id: q.id, status } });
      return { version, status, text };
    });
    content.forget();
    if (out.status === 'approved') record([out.text]);
    return { version: out.version, status: out.status };
  });

  app.get('/admin/questions/:questionId/history', { config: read, schema: { params: QuestionParams } }, async (req): Promise<V.VersionsView<unknown>> => ({ versions: await history(db, 'question', req.params.questionId) }));

  /** The AI writes five drafts. A person still has to approve each one. */
  app.post('/admin/questions/draft', { config: { gate: 'reviewer', limit: 'heavyModel' }, schema: { body: Type.Object({ topicId: Text(80, 3) }) } }, async (req, reply) => {
    const topic = topicById(req.body.topicId);
    if (!topic) throw invalid('Choose a topic.', 'topicId');
    const have = await db.many<{ id: string; text: string }>(sql`select id, text from questions where topic_id = ${topic.id}`);
    const { value } = await model.json(
      `You write spoken interview questions for students in India (Class 12 level unless told otherwise) preparing for merchant navy sponsorship interviews. Each has one clear question that takes 20 to 60 seconds to answer aloud, and marking points a non-expert could mark from. Only well-established facts; never fees, cutoffs, age or medical limits, salaries or anything that changes from year to year. Simple English. No em dashes.
Reply with one JSON object and nothing else: {"questions": [{"text": "...", "key": "marking points, 1 to 3 sentences", "level": 1}]}. Level 1 is recall, 2 is explain why, 3 is apply to a situation. Give exactly 5, mixed levels.`,
      `TOPIC: ${topic.name}${topic.topic.graduate ? ' (graduate engineers)' : ''}\nALREADY IN THE BANK, do not repeat or reword:\n${have.map((q) => `- ${q.text}`).join('\n').slice(0, 6_000)}`,
      parseDrafts,
      { maxTokens: 2_500, timeoutMs: 45_000, temperature: 0.7 },
    );
    const known = new Set(have.map((h) => h.id));
    const fresh = value.slice(0, 5).map((q) => ({ ...q, id: newQuestionId(topic.id, q.text) })).filter((q) => !known.has(q.id) && known.add(q.id));
    if (fresh.length) {
      await db.run(sql`insert into questions (id, topic_id, round, level, text, key, source) values ${join(fresh.map((q) => sql`(${q.id}, ${topic.id}, ${topic.round}, ${q.level}, ${q.text}, ${q.key}, 'ai')`))} on conflict (id) do nothing`);
    }
    await audit(db, req, { action: 'question.drafted', detail: { topic: topic.name, count: fresh.length } });
    content.forget();
    reply.status(201);
    return { added: fresh.length };
  });

  // --- lessons -----------------------------------------------------------------

  app.get('/admin/lessons', { config: read }, async (): Promise<{ lessons: V.LessonLine[] }> => {
    const [rows, notes] = await Promise.all([
      db.many<LessonRow & { reviewer: string | null }>(sql`select l.*, u.name as reviewer from lessons l left join users u on u.id = l.reviewed_by`),
      db.many<{ topic_id: string; approved: number }>(sql`select topic_id, count(*) filter (where status = 'approved')::int as approved from questions group by topic_id`),
    ]);
    const by = new Map(rows.map((l) => [l.topic_id, l]));
    const count = new Map(notes.map((n) => [n.topic_id, n.approved]));
    return {
      lessons: TOPICS.map((t) => {
        const l = by.get(t.id);
        return {
          topicId: t.id, topic: t.name, round: t.round, safety: t.safety, status: l ? l.status : 'missing', source: l?.source ?? null, version: l?.version ?? 0,
          updatedAt: l?.updated_at ?? null, reviewer: l?.reviewer ?? null, approvedQuestions: count.get(t.id) ?? 0,
        };
      }),
    };
  });

  app.get('/admin/lessons/:topicId', { config: read, schema: { params: TopicParams } }, async (req): Promise<V.LessonDetail> => {
    const topic = topicById(req.params.topicId);
    if (!topic) throw notFound('That topic');
    const l = await content.readLesson(topic.id);
    return {
      topicId: topic.id, topic: topic.name, round: topic.round, safety: topic.safety,
      lesson: l ? { ...l.content, status: l.status, source: l.source, version: l.version, updatedAt: l.updated_at } : null,
      versions: await history(db, 'lesson', topic.id),
    };
  });

  const Content = Type.Object({
    idea: Text(1_200), points: Type.Array(Text(400), { maxItems: 8 }), example: Text(1_200), trap: Text(800), body: Text(12_000),
    links: Type.Array(Type.Object({ label: Text(120), url: Text(500) }), { maxItems: 6 }),
  });

  app.put('/admin/lessons/:topicId', {
    config: write,
    schema: { params: TopicParams, body: Type.Object({ version: Type.Integer({ minimum: 0 }), content: Content, approve: Type.Boolean() }) },
  }, async (req) => {
    const topic = topicById(req.params.topicId);
    if (!topic) throw notFound('That topic');
    const bad = req.body.content.links.find((l) => l.url.trim() && !/^https:\/\/[^\s<>"']+$/i.test(l.url.trim()));
    if (bad) throw invalid('Links must start with https://', 'links');
    const clean = cleanLesson(req.body.content);
    if (!clean) throw invalid('Write the main idea and at least two points.', 'idea');
    const version = await db.tx(async (t) => {
      const old = await t.one<LessonRow>(sql`select * from lessons where topic_id = ${topic.id} for update`);
      if ((old?.version ?? 0) !== req.body.version) throw conflict('Someone changed that lesson while you were writing. Copy your text, then reload.');
      const status = req.body.approve ? 'approved' : 'draft';
      const by = req.body.approve ? me(req) : null;
      const at = by ? new Date().toISOString() : null;
      const next = (old?.version ?? 0) + 1;
      if (old) await keep(t, 'lesson', topic.id, old.version, { ...old.content, status: old.status, source: old.source }, me(req));
      await t.run(sql`
        insert into lessons (topic_id, content, source, status, version, reviewed_by, reviewed_at) values (${topic.id}, ${json(clean)}, 'person', ${status}, ${next}, ${by}, ${at})
        on conflict (topic_id) do update set content = excluded.content, source = 'person', status = excluded.status, version = excluded.version, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at, updated_at = now()`);
      await audit(t, req, { action: req.body.approve ? 'lesson.approved' : 'lesson.edited', detail: { topic: topic.name } });
      return next;
    });
    return { version, status: req.body.approve ? 'approved' : 'draft' };
  });

  /** Throws the lesson away so the AI writes a new draft from the approved questions. The old one stays in the history. */
  app.post('/admin/lessons/:topicId/rewrite', { config: { gate: 'reviewer', limit: 'heavyModel' }, schema: { params: TopicParams } }, async (req) => {
    const topic = topicById(req.params.topicId);
    if (!topic) throw notFound('That topic');
    const old = await content.readLesson(topic.id);
    const fresh = await content.rewrite(topic.id);
    if (!fresh) throw conflict('Approve some questions on this topic first. The lesson is written from their marking points.');
    if (old) await keep(db, 'lesson', topic.id, old.version, { ...old.content, status: old.status, source: old.source }, me(req));
    await audit(db, req, { action: 'lesson.rewritten', detail: { topic: topic.name } });
    return { version: fresh.version };
  });

  /** Writes a draft for every topic that has none, in the background. */
  app.post('/admin/lessons/draft-all', { config: { gate: 'reviewer', limit: 'heavyModel' } }, async (req) => {
    const have = new Set((await db.many<{ topic_id: string }>(sql`select topic_id from lessons`)).map((r) => r.topic_id));
    const ready = new Set((await content.bank()).map((q) => q.topicId));
    const todo = TOPICS.filter((t) => ready.has(t.id) && !have.has(t.id));
    for (const t of todo) await enqueue(db, 'lesson', t.id, {}, { again: true });
    jobs.kick();
    await audit(db, req, { action: 'lesson.draft-all', detail: { count: todo.length } });
    return { queued: todo.length };
  });

}
