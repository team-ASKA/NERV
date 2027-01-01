/**
 * The written test: its questions, and one attempt from start to finish.
 *
 * The browser gets questions and options, never which one is right, until the
 * test is over. The clock is the server's: an answer that comes after the end
 * is refused, and a test nobody handed in is marked with what was saved.
 */

import type { Config } from '../config.js';
import { courseById } from '../../shared/syllabus.js';
import { json, sql, type Db } from '../db/index.js';
import { ApiError, conflict, invalid, notFound } from '../errors.js';
import { settleAssignments } from './assignments.js';
import { rebuildLearner } from './record.js';
import { cetStarters } from '../../shared/cet/bank.js';
import { canFill, drawPaper, drawPractice, mark, readWhat, shuffle, type CetResult, type Met, type PoolItem } from '../../shared/cet/engine.js';
import { PRACTICE, SUBJECT_NAME, SUBJECT_TEST, paperById, type Subject } from '../../shared/cet/papers.js';
import { cetTopic } from '../../shared/cet/topics.js';
import type * as V from '../../shared/views.js';

export interface CetRow {
  id: string;
  topic_id: string;
  subject: Subject;
  level: number;
  text: string;
  options: string[];
  answer: number;
  solution: string;
  family: string;
  source: 'written' | 'made' | 'person';
  status: 'draft' | 'approved' | 'rejected';
  version: number;
}

interface Item {
  q: string;
  /** Positions in the stored options, in the order this student sees them. */
  o: number[];
  /** Which of those is right. */
  a: number;
}

export interface AttemptRow {
  id: string;
  user_id: string;
  institute_id: string | null;
  kind: 'practice' | 'test' | 'paper';
  what: string;
  items: Item[];
  size: number;
  answers: Array<number | null>;
  rev: number;
  wrong: number;
  started_at: string;
  ends_at: string | null;
  finished_at: string | null;
  answered: number;
  percent: number | null;
  result: CetResult | null;
  fair_play?: V.CbtFairPlay | null;
}

const CACHE_MS = 60_000;
/** An answer given in the last second may take a moment to arrive. */
const GRACE_MS = 10_000;

/** Its name for people. */
export function nameOf(what: string): string {
  const w = readWhat(what);
  if (!w) return 'Written test';
  if (w.kind === 'mistakes') return 'Old mistakes';
  if (w.kind === 'subject') return SUBJECT_NAME[w.id];
  return (w.kind === 'topic' ? cetTopic(w.id)?.name : paperById(w.id)?.name) ?? 'Written test';
}

/** Whether that can be taken at all. */
export function knownWhat(what: string): boolean {
  const w = readWhat(what);
  return w !== null && w.kind !== 'mistakes' && (w.kind === 'subject' || Boolean(w.kind === 'topic' ? cetTopic(w.id) : paperById(w.id)));
}

export class Cet {
  private cached: { at: number; rows: Map<string, CetRow>; pool: PoolItem[] } | null = null;
  constructor(private readonly db: Db, private readonly cfg: Pick<Config, 'askDrafts'>) {}

  /** Adds starter questions that are not there, and corrects untouched ones. What a person edited or decided stays. */
  async seed(): Promise<number> {
    const rows = cetStarters().map((q) => ({ id: q.id, topic_id: q.topicId, subject: q.subject, level: q.level, text: q.text, options: q.options, solution: q.solution, family: q.family, source: q.source }));
    const n = await this.db.run(sql`
      insert into cet_questions as c (id, topic_id, subject, level, text, options, answer, solution, family, source)
      select x.id, x.topic_id, x.subject, x.level, x.text, x.options, 0, x.solution, x.family, x.source
        from jsonb_to_recordset(${json(rows)}) as x(id text, topic_id text, subject text, level int, text text, options jsonb, solution text, family text, source text)
      on conflict (id) do update set level = excluded.level, text = excluded.text, options = excluded.options, solution = excluded.solution, updated_at = now()
       where c.source <> 'person' and c.status = 'draft' and c.version = 1
         and (c.level, c.text, c.options, c.solution) is distinct from (excluded.level, excluded.text, excluded.options, excluded.solution)`);
    if (n) this.forget();
    return n;
  }

  forget(): void {
    this.cached = null;
  }

  /** Every question by id, and those that may be asked now. */
  private async load() {
    if (!this.cached || Date.now() - this.cached.at > CACHE_MS) {
      const rows = await this.db.many<CetRow>(sql`select id, topic_id, subject, level, text, options, answer, solution, family, source, status, version from cet_questions`);
      this.cached = {
        at: Date.now(),
        rows: new Map(rows.map((q) => [q.id, q])),
        pool: rows.filter((q) => (q.status === 'approved' || (this.cfg.askDrafts && q.status === 'draft')) && cetTopic(q.topic_id)).map((q) => ({ id: q.id, topicId: q.topic_id, subject: q.subject, family: q.family })),
      };
    }
    return this.cached;
  }

  async pool(): Promise<PoolItem[]> {
    return (await this.load()).pool;
  }

  async fills(paperId: string): Promise<boolean> {
    const p = paperById(paperId);
    return p !== undefined && canFill(await this.pool(), p.counts);
  }

  /** Opens an attempt. Practice may be started again at will; of tests with a clock there is one at a time. */
  async start(user: { id: string; instituteId: string | null }, key: string, practice: boolean): Promise<string> {
    const w = readWhat(key);
    if (!w) throw invalid('Choose a test from the list.', 'what');
    const { rows, pool } = await this.load();
    const met = await this.met(user.id);
    let ids: string[] | null;
    let minutes: number | null = null;
    let wrong = 0;
    let kind: AttemptRow['kind'] = 'practice';
    if (w.kind === 'paper') {
      const p = paperById(w.id);
      if (!p) throw invalid('Choose a test from the list.', 'what');
      ids = drawPaper(pool, p.counts, met);
      [kind, minutes, wrong] = ['paper', p.minutes, p.wrong];
    } else if (w.kind === 'subject' && !practice) {
      ids = drawPaper(pool, { [w.id]: SUBJECT_TEST.questions }, met);
      [kind, minutes, wrong] = ['test', SUBJECT_TEST.minutes, SUBJECT_TEST.wrong];
    } else {
      const own = pool.filter((q) => (w.kind === 'topic' ? q.topicId === w.id : w.kind === 'subject' ? q.subject === w.id : met.get(q.id)?.last === false));
      if (w.kind === 'mistakes' && !own.length) throw conflict('There are no mistakes left to go back to.');
      ids = own.length ? drawPractice(own, PRACTICE.questions, met) : null;
    }
    if (!ids) throw new ApiError('unavailable', 'There are not enough checked questions for this yet. Ask your teacher.', { retryable: false });
    const items: Item[] = ids.map((id) => {
      const q = rows.get(id)!;
      const o = shuffle(q.options.map((_, i) => i));
      return { q: id, o, a: o.indexOf(q.answer) };
    });
    // One that ran out while nobody looked is marked first.
    if (kind !== 'practice') await this.closeLate(user.id);
    return this.db.tx(async (t) => {
      // Two taps at once: the second one waits here and then finds the first.
      if (!(await t.one(sql`select id from users where id = ${user.id} for update`))) throw notFound('Your account');
      if (kind !== 'practice') {
        if (await t.one(sql`select 1 as ok from cet_attempts where user_id = ${user.id} and finished_at is null and kind <> 'practice'`)) throw conflict('You have a test open. Finish it first.');
      }
      const row = await t.one<{ id: string }>(sql`
        insert into cet_attempts (user_id, institute_id, kind, what, items, size, answers, wrong, ends_at)
        values (${user.id}, ${user.instituteId}, ${kind}, ${key}, ${json(items)}, ${items.length}, ${json(items.map(() => null))}, ${wrong}, ${minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null}) returning id`);
      return row!.id;
    });
  }

  private async met(userId: string): Promise<Map<string, Met>> {
    return new Map((await this.db.many<{ question_id: string; times: number; last: boolean | null }>(sql`select question_id, times, last from cet_met where user_id = ${userId}`)).map((r) => [r.question_id, r]));
  }

  /** This person's attempt. One whose time is over is marked now. */
  async own(userId: string, id: string): Promise<AttemptRow> {
    const find = () => this.db.one<AttemptRow>(sql`select * from cet_attempts where id = ${id} and user_id = ${userId}`);
    const a = await find();
    if (!a) throw notFound('That test');
    if (!late(a)) return a;
    await this.finish(userId, id);
    return (await find())!;
  }

  /** Keeps the answers so far. The newest save counts; an older window is told. */
  async save(userId: string, id: string, rev: number, answers: Array<number | null>, fairPlay?: V.CbtFairPlay): Promise<{ rev: number; over: boolean }> {
    const out = await this.db.tx(async (t) => {
      const a = await t.one<AttemptRow>(sql`select * from cet_attempts where id = ${id} and user_id = ${userId} for update`);
      if (!a) throw notFound('That test');
      if (a.kind === 'practice') throw conflict('Practice saves each answer by itself.');
      if (a.finished_at || late(a)) return { rev: a.rev, over: true };
      if (answers.length !== a.size) throw invalid('Those answers do not belong to this test.', 'answers');
      const mergedFp = mergeFairPlay(a.fair_play, fairPlay);
      if (rev <= a.rev) {
        // The reply got lost and the browser sent it again.
        if (rev === a.rev && JSON.stringify(answers) === JSON.stringify(a.answers)) return { rev, over: false };
        throw conflict('This test is open in another window. Reload to see the answers saved there.');
      }
      await t.run(sql`update cet_attempts set answers = ${json(answers)}, rev = ${rev}, answered = ${answers.filter((x) => x !== null).length}, fair_play = ${mergedFp ? json(mergedFp) : a.fair_play ? json(a.fair_play) : null} where id = ${id}`);
      return { rev, over: false };
    });
    if (out.over) await this.finish(userId, id, fairPlay);
    return out;
  }

  /** One answer in practice, and at once whether it was right. The first answer stays. */
  async check(userId: string, id: string, n: number, choice: number): Promise<V.CetChecked> {
    const { rows } = await this.load();
    const { a, chosen, done } = await this.db.tx(async (t) => {
      const a = await t.one<AttemptRow>(sql`select * from cet_attempts where id = ${id} and user_id = ${userId} for update`);
      const item = a?.items[n];
      if (!a || !item) throw notFound('That question');
      if (a.kind !== 'practice') throw conflict('Solutions are shown when the test is over.');
      const before = a.answers[n] ?? null;
      const chosen = before ?? choice;
      if (before === null) {
        a.answers[n] = choice;
        await t.run(sql`update cet_attempts set answers = ${json(a.answers)}, answered = answered + 1 where id = ${id}`);
        await meet(t, userId, [{ q: item.q, topic: rows.get(item.q)?.topic_id ?? null, right: choice === item.a }]);
      }
      return { a, chosen, done: before === null && a.answers.every((x) => x !== null) };
    });
    if (done) await this.finish(userId, id);
    const item = a.items[n]!;
    const q = rows.get(item.q);
    const right = q ? item.o.indexOf(q.answer) : item.a;
    return { chosen, right, solution: q?.solution ?? '' };
  }

  /** Marks it. Doing so again changes nothing. */
  async finish(userId: string, id: string, fairPlay?: V.CbtFairPlay): Promise<void> {
    const n = await this.db.tx(async (t) => {
      const a = await t.one<{ id: string; fair_play: V.CbtFairPlay | null }>(sql`select id, fair_play from cet_attempts where id = ${id} and user_id = ${userId} and finished_at is null for update`);
      if (!a) return false;
      const mergedFp = mergeFairPlay(a.fair_play, fairPlay);
      if (mergedFp) await t.run(sql`update cet_attempts set fair_play = ${json(mergedFp)} where id = ${a.id}`);
      return this.close(t, a.id);
    });
    if (!n) return;
    await rebuildLearner(this.db, userId);
    await settleAssignments(this.db, userId);
  }

  private async close(t: Db, id: string): Promise<true> {
    const { rows } = await this.load();
    const a = (await t.one<AttemptRow>(sql`select * from cet_attempts where id = ${id} for update`))!;
    // A question may have been taken out of the bank since. Then it counts for nobody.
    const known = a.items.map((x, i) => ({ x, q: rows.get(x.q), given: a.answers[i] ?? null })).filter((k): k is typeof k & { q: CetRow } => k.q !== undefined);
    const result = mark(known.map((k) => ({ topicId: k.q.topic_id, subject: k.q.subject, right: k.x.a })), known.map((k) => k.given), Number(a.wrong));
    const end = a.ends_at ? Math.min(Date.now(), Date.parse(a.ends_at)) : Date.now();
    await t.run(sql`update cet_attempts set finished_at = ${new Date(end).toISOString()}, result = ${json(result)}, percent = ${result.percent}, answered = ${result.right + result.wrong} where id = ${id}`);
    // Practice counted each answer as it was given.
    if (a.kind !== 'practice' && result.right + result.wrong) await meet(t, a.user_id, known.map((k) => ({ q: k.q.id, topic: k.q.topic_id, right: k.given === null ? null : k.given === k.x.a })));
    return true;
  }

  /** Tests nobody handed in. */
  async closeLate(userId?: string): Promise<number> {
    const open = await this.db.many<{ id: string; user_id: string }>(sql`select id, user_id from cet_attempts where finished_at is null and ends_at < now() - make_interval(secs => ${GRACE_MS / 1000}) ${userId ? sql`and user_id = ${userId}` : sql``} order by ends_at limit 200`);
    for (const a of open) await this.finish(a.user_id, a.id);
    return open.length;
  }

  /** The attempt as a page shows it: with the right answers only once it is over, or once they were checked. */
  async view(a: AttemptRow): Promise<V.CetAttempt> {
    const { rows } = await this.load();
    const over = a.finished_at !== null;
    const w = readWhat(a.what);
    const sections = w?.kind === 'paper' ? paperById(w.id)?.sections : undefined;
    let standing: V.CohortStanding | null = null;
    if (over && a.kind !== 'practice' && a.percent !== null && a.institute_id) {
      const peers = await this.db.many<{ user_id: string; best: number }>(sql`
        select user_id, max(percent)::int as best
          from cet_attempts
         where institute_id = ${a.institute_id} and what = ${a.what} and finished_at is not null and percent is not null
         group by user_id`);
      if (peers.length > 0) {
        const scores = peers.map((p) => (p.user_id === a.user_id ? Math.max(p.best, a.percent!) : p.best));
        const mine = a.percent;
        const higher = scores.filter((s) => s > mine).length;
        const lowerOrEq = scores.filter((s) => s <= mine).length;
        standing = {
          rank: higher + 1,
          total: scores.length,
          percentile: scores.length === 1 ? 100 : Math.round((lowerOrEq / scores.length) * 100),
          cohortAvg: Math.round(scores.reduce((acc, s) => acc + s, 0) / scores.length),
          topScore: Math.max(...scores),
        };
      }
    }
    return {
      id: a.id, kind: a.kind, what: a.what, name: nameOf(a.what), startedAt: a.started_at, endsAt: a.ends_at, now: new Date().toISOString(), finishedAt: a.finished_at,
      rev: a.rev, wrong: Number(a.wrong), ...(sections ? { sections } : {}), fairPlay: a.fair_play ?? null, standing, result: over ? a.result : null,
      questions: a.items.map((x, n) => {
        const q = rows.get(x.q);
        const given = a.answers[n] ?? null;
        const open = over || (a.kind === 'practice' && given !== null);
        const right = q ? x.o.indexOf(q.answer) : x.a;
        return {
          n, topicId: q?.topic_id ?? '', topic: cetTopic(q?.topic_id)?.name ?? '', subject: q?.subject ?? 'gk', level: q?.level ?? 1,
          text: q?.text ?? 'This question was taken out of the bank.', options: q ? x.o.map((i) => q.options[i]!) : [], given,
          ...(open ? { right, solution: q?.solution ?? '', corrected: right !== x.a } : {}),
        };
      }),
    };
  }
}

function mergeFairPlay(prev: V.CbtFairPlay | null | undefined, next: V.CbtFairPlay | undefined): V.CbtFairPlay | null {
  if (!prev && !next) return null;
  return {
    tabSwitches: Math.max(prev?.tabSwitches ?? 0, next?.tabSwitches ?? 0),
    focusLosses: Math.max(prev?.focusLosses ?? 0, next?.focusLosses ?? 0),
    fullscreenExits: Math.max(prev?.fullscreenExits ?? 0, next?.fullscreenExits ?? 0),
  };
}

const late = (a: Pick<AttemptRow, 'finished_at' | 'ends_at'>): boolean => !a.finished_at && a.ends_at !== null && Date.parse(a.ends_at) + GRACE_MS < Date.now();

async function meet(t: Db, userId: string, list: Array<{ q: string; topic: string | null; right: boolean | null }>): Promise<void> {
  await t.run(sql`
    insert into cet_met as m (user_id, question_id, topic_id, rights, last)
    select ${userId}::uuid, x.q, x.topic, case when x."right" then 1 else 0 end, x."right"
      from jsonb_to_recordset(${json(list)}) as x(q text, topic text, "right" boolean)
      join cet_questions c on c.id = x.q
    on conflict (user_id, question_id) do update set times = m.times + 1, rights = m.rights + excluded.rights, last = excluded.last, last_at = now()`);
}

/** Graduates of engineering colleges come in without IMU-CET. */
export const needsCet = (courseId: string | undefined): boolean => !courseById(courseId)?.graduate;

/** The last answer to every question, added up by topic. */
export const topicTallies = (db: Db, userId: string): Promise<Array<{ topic_id: string; right: number; wrong: number }>> =>
  db.many(sql`select topic_id, count(*) filter (where last)::int as "right", count(*) filter (where not last)::int as wrong from cet_met where user_id = ${userId} group by topic_id`);
