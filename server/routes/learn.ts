/** The student's own pages: home, the 13-week course, lessons, progress. */

import { Type } from 'typebox';
import { who, type Caller } from '../access.js';
import { sql, type Db } from '../db/index.js';
import { ApiError, invalid, notFound } from '../errors.js';
import { openAssignments, settleAssignments, type AssignmentRow } from '../learning/assignments.js';
import { allowance, courseIdOf, doneThisWeek, doneRounds, liveInterview, publicPlan, weekOf } from '../learning/interviews.js';
import { needsCet, topicTallies } from '../learning/cet.js';
import { PRACTICE_EVERY, ideaView, loadIdeas, loadMind, mindView, think, unread } from '../learning/mind.js';
import { beginCoach, coachView, loadCoach, readyCoach, replyToCoach } from '../learning/coach.js';
import { block } from '../lib/contact.js';
import { BUILDS_ON } from '../../shared/graph.js';
import { loadForm } from '../learning/form.js';
import { indiaDayStart } from '../lib/time.js';
import { CET_TOPICS, CET_WEEKS } from '../../shared/cet/topics.js';
import { averageOf, interviewHistory, isMistake, lastMarks, loadMastery, scored, streak } from '../learning/record.js';
import type { App, Services } from '../services.js';
import {
  COURSE_WEEKS, SESSION_KINDS, bandOf, courseTopics, recommendKind, standing, topicById, type CourseKind, type SessionKind,
} from '../../shared/learning.js';
import { AREAS } from '../../shared/rounds.js';
import { courseById } from '../../shared/syllabus.js';
import { IdParams, Maybe, Text, Uuid } from './schemas.js';
import { studentResourcesFor, studentTestsFor } from './resources.js';
import { mergedCurriculum } from './teach/curriculum.js';
import type * as V from '../../shared/views.js';

export const TopicParams = Type.Object({ topicId: Text(80, 3) });

/** A topic this student's course includes. */
export function ownTopic(c: Caller, id: string) {
  const t = courseTopics(courseIdOf(c)).find((x) => x.id === id);
  if (!t) throw notFound('That topic');
  return t;
}

export const assignmentView = (a: AssignmentRow & { done_at: string | null; so_far: number }) => ({
  id: a.id, title: a.title, note: a.note, type: a.type, kind: a.kind, company: a.company, amount: a.amount, paper: a.paper, dueOn: a.due_on, doneAt: a.done_at, soFar: a.so_far,
  topicId: a.topic_id, topic: a.topic_id ? topicById(a.topic_id)?.name ?? null : null,
});

const announcementsFor = (db: Db, c: Caller) =>
  c.member
    ? db.many<{ id: string; title: string; body: string; author: string; at: string; read: boolean }>(sql`
        select a.id, a.title, a.body, a.author_name as author, a.created_at as at, r.read_at is not null as read
          from announcements a left join announcement_reads r on r.announcement_id = a.id and r.user_id = ${c.user.id}
         where a.institute_id = ${c.member.institute_id} and (a.batch_id is null or a.batch_id = ${c.member.batch_id})
           and (a.ends_on is null or a.ends_on >= (now() at time zone 'Asia/Kolkata')::date) and a.created_at > now() - interval '60 days'
         order by a.created_at desc limit 20`)
    : Promise.resolve([]);

export function learnRoutes(app: App, s: Services): void {
  const { db, content } = s;
  const learner = { gate: 'learner' } as const;

  app.get('/learn', { config: learner }, async (req): Promise<V.LearnHome> => {
    const c = who(req);
    const uid = c.user.id;
    const [bank, mastery, last, sums, history, used, live, done, work, news, comments] = await Promise.all([
      content.bank(), loadMastery(db, uid), lastMarks(db, uid), summary(db, uid), interviewHistory(db, uid), allowance(db, c), liveInterview(db, uid), doneThisWeek(db, c), openAssignments(db, uid), announcementsFor(db, c),
      db.many<{ interview_id: string; author: string; at: string }>(sql`
        select c.interview_id, c.author_name as author, c.created_at as at from report_comments c join interviews i on i.id = c.interview_id
         where i.user_id = ${uid} and c.read_at is null and c.author_id is distinct from ${uid}::uuid order by c.created_at desc limit 10`),
    ]);
    const today = indiaDayStart();
    const [reads, did, form, tallies, liveTests, resources] = await Promise.all([
      db.many<{ topic_id: string; today: boolean }>(sql`select topic_id, read_at >= ${today}::timestamptz as today from lesson_reads where user_id = ${uid} order by read_at desc`),
      db.one<{ practice: number; written: number }>(sql`select
        (select count(*)::int from answer_marks where user_id = ${uid} and source = 'practice' and created_at >= ${today}::timestamptz) as practice,
        (select coalesce(sum(answered), 0)::int from cet_attempts where user_id = ${uid} and coalesce(finished_at, started_at) >= ${today}::timestamptz) as written`),
      loadForm(db, uid), topicTallies(db, uid), studentTestsFor(db, c), studentResourcesFor(db, c),
    ]);
    const week = weekOf(c);
    const customWeek = c.member && week
      ? await db.one<{ title: string; benchmark: boolean }>(sql`select title, benchmark from institute_curriculum where institute_id = ${c.member.institute_id} and week = ${week}`)
      : null;
    const plan = COURSE_WEEKS.find((w) => w.week === week) ?? null;
    const weekTitle = customWeek?.title ?? plan?.title ?? null;
    const weekBenchmark = customWeek?.benchmark ?? plan?.benchmark ?? false;
    const theme = new Set(plan?.topics ?? []);
    const own = courseTopics(courseIdOf(c));
    const mine = new Set(own.map((t) => t.id));
    const now = Date.now();
    const readNow = reads.find((r) => r.today && mine.has(r.topic_id))?.topic_id;
    const seen = new Set(reads.map((r) => r.topic_id));
    const unread = [...(plan?.topics ?? []).filter((t) => mine.has(t)), ...own.map((t) => t.id)].find((t) => !seen.has(t));
    const lesson = own.find((t) => t.id === (readNow ?? unread));
    const tally = new Map(tallies.map((t) => [t.topic_id, t]));
    const weekTopics = CET_WEEKS.find((w) => w.week === (week ?? 1))?.topics ?? [];
    // The one of this week they have answered least, or none in the weeks without new topics.
    const least = [...weekTopics].sort((a, b) => answers(tally.get(a)) - answers(tally.get(b)))[0];
    const cetTopic = CET_TOPICS.find((t) => t.id === least);
    const kind = recommendKind(done, weekBenchmark, week);
    return {
      week: plan && weekTitle ? { number: plan.week, of: COURSE_WEEKS.length, title: weekTitle, benchmark: weekBenchmark, done } : null,
      next: { kind, label: SESSION_KINDS[kind].label },
      kinds: (Object.keys(SESSION_KINDS) as SessionKind[]).filter((k): k is CourseKind => k !== 'retake').map((k) => ({
        kind: k, label: SESSION_KINDS[k].label, minutes: k === 'mock' ? 30 : SESSION_KINDS[k].minutes,
        questions: Object.values(SESSION_KINDS[k].rounds).reduce((n, r) => n + r.main, 0),
      })),
      allowance: used,
      active: live ? { id: live.id, startedAt: live.created_at, plan: publicPlan(live.plan, await doneRounds(db, live.id)) } : null,
      topics: own.map((t) => {
        const m = mastery.get(t.id);
        return {
          id: t.id, name: t.name, round: t.round, safety: t.safety, standing: standing(m), attempts: m?.attempts ?? 0,
          due: Boolean(m?.dueAt && Date.parse(m.dueAt) <= now), thisWeek: theme.has(t.id),
        };
      }),
      today: {
        lesson: lesson ? { id: lesson.id, name: lesson.name, read: Boolean(readNow) } : null,
        practice: { done: did!.practice, of: 3 },
        written: needsCet(courseIdOf(c)) ? { done: did!.written, of: 10, topic: cetTopic ? { id: cetTopic.id, name: cetTopic.name } : null } : null,
      },
      formFilled: Object.keys(form.form).length > 0,
      history: history.slice(-20),
      // Counted as the practice page does, so that it has as many as this promises.
      mistakes: bank.filter((q) => mine.has(q.topicId) && isMistake(last.get(q.id))).length,
      practiceDone: sums.practice,
      streak: streak(sums.days),
      assignments: work.map(assignmentView),
      announcements: news,
      comments: comments.map((x) => ({ interviewId: x.interview_id, author: x.author, at: x.at })),
      liveTests: liveTests.filter((t) => t.status === 'live').slice(0, 6),
      resourcesCount: resources.length,
    };
  });

  /** All thirteen weeks (with any institute curriculum updates), plus institute resources. */
  app.get('/learn/course', { config: learner }, async (req): Promise<V.CourseView> => {
    const c = who(req);
    const [mastery, reads, curriculum, resources] = await Promise.all([
      loadMastery(db, c.user.id),
      db.many<{ topic_id: string }>(sql`select topic_id from lesson_reads where user_id = ${c.user.id}`),
      c.member ? mergedCurriculum(db, c.member.institute_id) : Promise.resolve(null),
      studentResourcesFor(db, c),
    ]);
    const read = new Set(reads.map((r) => r.topic_id));
    const own = new Map(courseTopics(courseIdOf(c)).map((t) => [t.id, t]));
    const view = (id: string) => {
      const t = own.get(id);
      const m = mastery.get(id);
      return t ? [{ id, name: t.name, round: t.round, safety: t.safety, standing: standing(m), attempts: m?.attempts ?? 0, read: read.has(id) }] : [];
    };
    const weeks = curriculum
      ? curriculum.map((w) => {
          const builtIn = w.topics.filter((t) => !t.custom).flatMap((t) => view(t.id));
          const customTopics = w.topics.filter((t) => t.custom || !own.has(t.id)).map((t) => ({ id: t.id, name: t.name, round: t.round }));
          return {
            week: w.week,
            title: w.title,
            summary: w.summary || undefined,
            benchmark: w.benchmark,
            customized: w.customized,
            topics: builtIn,
            ...(customTopics.length ? { customTopics } : {}),
          };
        })
      : COURSE_WEEKS.map((w) => ({ week: w.week, title: w.title, benchmark: w.benchmark, topics: w.topics.flatMap(view) }));
    const placed = new Set(weeks.flatMap((w) => w.topics.map((t) => t.id)));
    return {
      week: weekOf(c),
      course: courseById(courseIdOf(c))?.label ?? null,
      startsOn: c.batch?.starts_on ?? null,
      weeks,
      // Topics no week names, so nothing in the course is hidden.
      extra: [...own.keys()].filter((id) => !placed.has(id)).flatMap(view),
      resources,
    };
  });

  app.get('/learn/lessons/:topicId', { config: { gate: 'learner', limit: 'lesson' }, schema: { params: TopicParams } }, async (req): Promise<V.LessonView> => {
    const c = who(req);
    const topic = ownTopic(c, req.params.topicId);
    const row = await content.lesson(topic.id, { userId: c.user.id, instituteId: c.member?.institute_id ?? null });
    if (!row) throw new ApiError('unavailable', 'The lesson for this topic is not ready yet. You can still practise it.', { retryable: false });
    const read = await db.one<{ version: number }>(sql`select version from lesson_reads where user_id = ${c.user.id} and topic_id = ${topic.id}`);
    return {
      topicId: topic.id, topic: topic.name, round: topic.round, safety: topic.safety,
      // Said on the page, so nobody mistakes a draft for checked teaching.
      checked: row.status === 'approved', version: row.version, read: read !== null, ...row.content,
    };
  });

  /** The training ground: every topic, the ideas found under it, and what the agent suggests. */
  app.get('/learn/map', { config: learner }, async (req): Promise<V.KnowledgeView> => {
    const c = who(req);
    const uid = c.user.id;
    const [mastery, ideas, mind, reads, waiting, job, open] = await Promise.all([
      loadMastery(db, uid), loadIdeas(db, uid), loadMind(db, uid),
      db.many<{ topic_id: string }>(sql`select topic_id from lesson_reads where user_id = ${uid}`),
      unread(db, uid),
      db.one<{ status: string }>(sql`select status from jobs where kind = 'mind' and key = ${uid}`),
      db.one<{ id: string; topicId: string; idea: string }>(sql`select id, topic_id as "topicId", idea from coach_sessions where user_id = ${uid} and done_at is null and updated_at > now() - interval '12 hours' order by updated_at desc limit 1`),
    ]);
    let thinking = job?.status === 'queued' || job?.status === 'running';
    // Answers from before there was a map, or from a time when the model was away.
    if (!thinking && (waiting >= PRACTICE_EVERY || mind?.stale) && s.model.ready && job?.status !== 'failed') {
      await think(db, uid);
      s.jobs.kick();
      thinking = true;
    }
    // The first word of the coach should not wait for a library.
    void readyCoach().catch(() => undefined);
    const read = new Set(reads.map((r) => r.topic_id));
    const theme = new Set(COURSE_WEEKS.find((w) => w.week === weekOf(c))?.topics ?? []);
    const own = courseTopics(courseIdOf(c));
    const mine = new Set(own.map((t) => t.id));
    return {
      topics: own.map((t) => {
        const m = mastery.get(t.id);
        return {
          id: t.id, name: t.name, round: t.round, safety: t.safety, standing: standing(m), attempts: m?.attempts ?? 0,
          due: Boolean(m?.dueAt && Date.parse(m.dueAt) <= Date.now()), thisWeek: theme.has(t.id), read: read.has(t.id),
        };
      }),
      links: BUILDS_ON.filter(([a, b]) => mine.has(a) && mine.has(b)).map(([a, b]) => [a, b]),
      ideas: ideas.filter((i) => !i.dismissed && mine.has(i.topic_id)).map(ideaView),
      mind: mindView(mind), thinking, unread: waiting, open: open && mine.has(open.topicId) ? open : null,
    };
  });

  /** The coach: a few minutes on one idea. */
  const payer = (c: Caller) => ({ userId: c.user.id, instituteId: c.member?.institute_id ?? null });
  app.post('/learn/coach', {
    config: { gate: 'learner', limit: 'coach' }, schema: { body: Type.Object({ topicId: Text(80, 3), ideaId: Maybe(Uuid), mode: Type.Union([Type.Literal('teach'), Type.Literal('test')]) }) },
  }, async (req): Promise<V.CoachView> => {
    const c = who(req);
    const { topicId, ideaId, mode } = req.body;
    return coachView(await beginCoach(s, payer(c), { topicId: ownTopic(c, topicId).id, ideaId, mode }), await loadIdeas(db, c.user.id));
  });
  app.get('/learn/coach/:id', { config: learner, schema: { params: IdParams } }, async (req): Promise<V.CoachView> => {
    const { id: uid } = who(req).user;
    return coachView(await loadCoach(db, uid, req.params.id), await loadIdeas(db, uid));
  });
  app.post('/learn/coach/:id', {
    config: { gate: 'learner', limit: 'coach' }, schema: { params: IdParams, body: Type.Object({ at: Type.Integer({ minimum: 1, maximum: 60 }), said: Text(4_000, 1) }) },
  }, async (req): Promise<V.CoachView> => {
    const c = who(req);
    const said = block(req.body.said, 2_000);
    if (!said) throw invalid('Say or type an answer first.', 'said');
    const row = await replyToCoach(s, payer(c), req.params.id, req.body.at, said);
    return coachView(row, await loadIdeas(db, c.user.id));
  });

  /** "This is not right." It is not used any more, and does not come back. */
  app.delete('/learn/ideas/:id', { config: learner, schema: { params: IdParams } }, async (req) => {
    const done = await db.one(sql`update learner_ideas set dismissed = true, quote = '', note = '' where id = ${req.params.id} and user_id = ${who(req).user.id} returning id`);
    if (!done) throw notFound('That idea');
    return { done: true };
  });

  app.post('/learn/lessons/:topicId/read', { config: learner, schema: { params: TopicParams } }, async (req) => {
    const c = who(req);
    const topic = ownTopic(c, req.params.topicId);
    const row = await content.readLesson(topic.id);
    if (!row) throw notFound('That lesson');
    await db.run(sql`insert into lesson_reads (user_id, topic_id, version) values (${c.user.id}, ${topic.id}, ${row.version})
      on conflict (user_id, topic_id) do update set version = excluded.version, read_at = now()`);
    await settleAssignments(db, c.user.id);
    return { done: true };
  });

  /** Past results stay readable after the course ends, so this needs only an account. */
  app.get('/learn/progress', { config: { gate: 'account' } }, async (req): Promise<V.ProgressView> => {
    const c = who(req);
    const [answered, history, mastery, rounds, { days }] = await Promise.all([
      db.one<{ n: number }>(sql`select count(*)::int as n from answer_marks where user_id = ${c.user.id}`), interviewHistory(db, c.user.id), loadMastery(db, c.user.id),
      db.many<{ round: string; marked: number; percent: number | null }>(sql`
        select split_part(topic_id, '.', 1) as round, count(mark)::int as marked, round(avg(mark) * 25)::int as percent from answer_marks
         where user_id = ${c.user.id} and counts and created_at > now() - interval '28 days' group by 1`),
      summary(db, c.user.id),
    ]);
    const average = averageOf(history);
    return {
      interviews: history,
      benchmarks: scored(history).filter((h) => h.benchmark),
      average,
      band: average === null ? null : bandOf(average),
      answered: answered!.n,
      streak: streak(days),
      activeDays: days,
      rounds: AREAS.map((r) => ({ round: r, marked: rounds.find((x) => x.round === r)?.marked ?? 0, percent: rounds.find((x) => x.round === r)?.percent ?? null })),
      topics: courseTopics(courseIdOf(c)).map((t) => {
        const m = mastery.get(t.id);
        return { id: t.id, name: t.name, round: t.round, safety: t.safety, standing: standing(m), attempts: m?.attempts ?? 0, lastMark: m?.lastMark ?? null, lastAt: m?.lastAt ?? null };
      }),
    };
  });

  app.post('/announcements/:id/read', { config: { gate: 'account' }, schema: { params: IdParams } }, async (req) => {
    const c = who(req);
    await db.run(sql`insert into announcement_reads (announcement_id, user_id)
      select id, ${c.user.id}::uuid from announcements where id = ${req.params.id} and institute_id = ${c.member?.institute_id ?? null} on conflict do nothing`);
    return { done: true };
  });
}

const answers = (t: { right: number; wrong: number } | undefined): number => (t ? t.right + t.wrong : 0);

/** Added up by rebuildLearner after every report and practice answer. */
const summary = async (db: Db, userId: string): Promise<{ days: string[]; practice: number }> =>
  (await db.one<{ days: string[]; practice: number }>(sql`select active_days as days, practice_done as practice from learner_stats where user_id = ${userId}`)) ?? { days: [], practice: 0 };
