/** The written test for the student: what there is, one topic, and an attempt. */

import { Type } from 'typebox';
import { who } from '../access.js';
import { sql } from '../db/index.js';
import { notFound } from '../errors.js';
import { nameOf, needsCet, topicTallies, type AttemptRow } from '../learning/cet.js';
import { courseIdOf, weekOf } from '../learning/interviews.js';
import type { App, Services } from '../services.js';
import { canFill, readAnswers, topicStanding } from '../../shared/cet/engine.js';
import { PAPERS, SUBJECTS, SUBJECT_NAME, SUBJECT_TEST, sizeOf } from '../../shared/cet/papers.js';
import { CET_TOPICS, CET_WEEKS } from '../../shared/cet/topics.js';
import { IdParams, Maybe, Text } from './schemas.js';
import type * as V from '../../shared/views.js';

const WEEK_OF = new Map(CET_WEEKS.flatMap((w) => w.topics.map((t) => [t, w.week] as const)));
/** What a list shows of an attempt. */
export const pastView = (a: Pick<AttemptRow, 'id' | 'what' | 'kind' | 'finished_at' | 'started_at' | 'percent' | 'size' | 'answered' | 'fair_play'> & { marks: number | null }): V.CetPast => ({
  id: a.id, what: a.what, name: nameOf(a.what), kind: a.kind, date: a.finished_at ?? a.started_at, percent: a.percent, marks: a.marks, size: a.size, answered: a.answered, fairPlay: a.fair_play ?? null,
});
export const PAST = sql`id, user_id, what, kind, started_at, finished_at, percent, size, answered, fair_play, (result->>'marks')::float8 as marks`;
const Choice = Type.Integer({ minimum: 0, maximum: 3 });
const FairPlayInput = Type.Object({
  tabSwitches: Type.Integer({ minimum: 0, maximum: 500 }),
  focusLosses: Type.Integer({ minimum: 0, maximum: 500 }),
  fullscreenExits: Type.Integer({ minimum: 0, maximum: 500 }),
});

export function cetRoutes(app: App, s: Services): void {
  const { db, cet } = s;

  const topics = async (userId: string): Promise<V.CetTopicState[]> => {
    const [pool, tallies] = await Promise.all([cet.pool(), topicTallies(db, userId)]);
    const by = new Map(tallies.map((t) => [t.topic_id, t]));
    const count = new Map<string, number>();
    for (const q of pool) count.set(q.topicId, (count.get(q.topicId) ?? 0) + 1);
    return CET_TOPICS.map((t) => {
      const x = by.get(t.id);
      return { id: t.id, name: t.name, subject: t.subject, standing: topicStanding(x?.right ?? 0, x?.wrong ?? 0), right: x?.right ?? 0, wrong: x?.wrong ?? 0, questions: count.get(t.id) ?? 0, week: WEEK_OF.get(t.id) ?? null };
    });
  };

  app.get('/cet', { config: { gate: 'learner' } }, async (req): Promise<V.CetHome> => {
    const c = who(req);
    const uid = c.user.id;
    await cet.closeLate(uid);
    const [pool, states, tried, past, active, wrong] = await Promise.all([
      cet.pool(), topics(uid),
      db.many<{ what: string; tries: number; best: number | null }>(sql`select what, count(*)::int as tries, max(percent) as best from cet_attempts where user_id = ${uid} and finished_at is not null and kind <> 'practice' group by what`),
      db.many<Parameters<typeof pastView>[0]>(sql`select ${PAST} from cet_attempts where user_id = ${uid} and finished_at is not null and kind <> 'practice' order by finished_at desc limit 40`),
      db.one<{ id: string; what: string; ends_at: string }>(sql`select id, what, ends_at from cet_attempts where user_id = ${uid} and finished_at is null and kind <> 'practice'`),
      db.many<{ question_id: string }>(sql`select question_id from cet_met where user_id = ${uid} and last = false`),
    ]);
    const by = new Map(tried.map((t) => [t.what, t]));
    const inPool = new Set(pool.map((q) => q.id));
    return {
      needed: needsCet(courseIdOf(c)),
      week: weekOf(c),
      weeks: CET_WEEKS.map((w) => {
        const what = w.test.kind === 'paper' ? w.test.id : `subject:${w.test.id}`;
        return { week: w.week, title: w.title, topics: [...w.topics], test: { what, name: nameOf(what) } };
      }),
      papers: PAPERS.map((p) => ({
        id: p.id, name: p.name, company: p.company ?? null, minutes: p.minutes, wrong: p.wrong, basis: p.basis, note: p.note, counts: p.counts, ...(p.sections ? { sections: p.sections } : {}), questions: sizeOf(p),
        ready: canFill(pool, p.counts), best: by.get(p.id)?.best ?? null, tries: by.get(p.id)?.tries ?? 0,
      })),
      subjects: SUBJECTS.map((x) => ({ id: x, name: SUBJECT_NAME[x], ready: canFill(pool, { [x]: SUBJECT_TEST.questions }), best: by.get(`subject:${x}`)?.best ?? null })),
      topics: states,
      mistakes: wrong.filter((x) => inPool.has(x.question_id)).length,
      active: active ? { id: active.id, name: nameOf(active.what), endsAt: active.ends_at } : null,
      past: past.map(pastView),
    };
  });

  app.get('/cet/topics/:topicId', { config: { gate: 'learner' }, schema: { params: Type.Object({ topicId: Text(80, 3) }) } }, async (req): Promise<V.CetTopicView> => {
    const t = CET_TOPICS.find((x) => x.id === req.params.topicId);
    if (!t) throw notFound('That topic');
    const state = (await topics(who(req).user.id)).find((x) => x.id === t.id)!;
    return { topic: { ...state, note: t.note, facts: [...t.facts] } };
  });

  /** A paper or a subject runs against the clock. A topic, or a subject with `practice`, shows each solution at once. */
  app.post('/cet/attempts', {
    config: { gate: 'learner', limit: 'testStart' },
    schema: { body: Type.Object({ what: Text(80, 2), practice: Maybe(Type.Boolean()) }) },
  }, async (req, reply): Promise<{ id: string }> => {
    const c = who(req);
    const id = await cet.start({ id: c.user.id, instituteId: c.member?.institute_id ?? null }, req.body.what, req.body.practice === true);
    reply.status(201);
    return { id };
  });

  /** Old results stay readable after the course, so this needs only an account. */
  app.get('/cet/attempts/:id', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req): Promise<V.CetAttempt> => cet.view(await cet.own(who(req).user.id, req.params.id)));

  app.put('/cet/attempts/:id/answers', {
    config: { gate: 'learner', limit: 'testAnswer' },
    schema: { params: IdParams, body: Type.Object({ rev: Type.Integer({ minimum: 1, maximum: 1_000_000 }), answers: Type.String({ pattern: '^[0-3-]{1,200}$' }), fairPlay: Maybe(FairPlayInput) }) },
  }, async (req) => cet.save(who(req).user.id, req.params.id, req.body.rev, readAnswers(req.body.answers), req.body.fairPlay));

  app.post('/cet/attempts/:id/check', {
    config: { gate: 'learner', limit: 'testAnswer' },
    schema: { params: IdParams, body: Type.Object({ n: Type.Integer({ minimum: 0, maximum: 199 }), choice: Choice }) },
  }, async (req): Promise<V.CetChecked> => cet.check(who(req).user.id, req.params.id, req.body.n, req.body.choice));

  app.post('/cet/attempts/:id/finish', {
    config: { gate: 'account' },
    schema: { params: IdParams, body: Type.Optional(Type.Object({ fairPlay: Maybe(FairPlayInput) })) },
  }, async (req) => {
    const uid = who(req).user.id;
    await cet.own(uid, req.params.id);
    await cet.finish(uid, req.params.id, req.body?.fairPlay);
    return { done: true };
  });
}
