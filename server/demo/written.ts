/** Written tests of the sample students: drawn and marked by the code of real ones, with invented answers. */

import { randomUUID } from 'node:crypto';
import { join, json, sql, type Db } from '../db/index.js';
import { DAY } from '../lib/time.js';
import type { CetRow } from '../learning/cet.js';
import { drawPaper, drawPractice, mark, shuffle, type Met } from '../../shared/cet/engine.js';
import { PRACTICE, SUBJECT_TEST, SUBJECTS, paperById } from '../../shared/cet/papers.js';
import { CET_WEEKS } from '../../shared/cet/topics.js';

export interface Writer {
  userId: string;
  instituteId: string;
  /** How well they answer at the start, and what they gain in the whole course, 0 to 1. */
  start: number;
  gain: number;
  /** When their course began and the last moment they did anything. */
  begin: number;
  end: number;
}

/** What the paper given to the class was: it is marked off for whoever took it in time. */
export const CLASS_PAPER = 'imu-cet-half';

export async function writeTests(t: Db, rows: readonly CetRow[], w: Writer, r: () => number): Promise<void> {
  const by = new Map(rows.map((q) => [q.id, q]));
  const pool = rows.map((q) => ({ id: q.id, topicId: q.topic_id, subject: q.subject, family: q.family }));
  const met = new Map<string, Met & { rights: number; at: number }>();
  const knack = new Map(SUBJECTS.map((s) => [s, (r() - 0.5) * 0.24]));
  /** Everybody finds these hard, so that the class has something in common. */
  const hard = new Set(['physics.magnetism', 'chemistry.organic', 'maths.derivatives']);
  const attempts: ReturnType<typeof sql>[] = [];

  const sit = (kind: 'practice' | 'test' | 'paper', what: string, ids: string[] | null, at: number, minutes: number | null, wrong: number) => {
    if (!ids?.length || at > w.end) return;
    const far = Math.min(1, (at - w.begin) / (90 * DAY));
    const items = ids.map((id) => {
      const q = by.get(id)!;
      const o = shuffle([0, 1, 2, 3], r);
      return { q: id, o, a: o.indexOf(q.answer) };
    });
    const answers = items.map((x) => {
      const q = by.get(x.q)!;
      const again = met.get(x.q);
      const knows = 0.2 + w.start * 0.62 + w.gain * far * 0.8 + knack.get(q.subject)! - (q.level - 2) * 0.08 + (again ? 0.12 : 0) - (hard.has(q.topic_id) ? 0.26 : 0);
      const luck = r();
      if (luck < knows) return x.a;
      // Careful students leave out more of what they do not know.
      if (kind !== 'practice' && r() < 0.2 + w.start * 0.4) return null;
      return (x.a + 1 + Math.floor(r() * 3)) % 4;
    });
    const result = mark(items.map((x) => ({ topicId: by.get(x.q)!.topic_id, subject: by.get(x.q)!.subject, right: x.a })), answers, wrong);
    const took = (minutes ?? 9) * (0.82 + r() * 0.17) * 60_000;
    const iso = (ms: number) => new Date(ms).toISOString();
    attempts.push(sql`(${randomUUID()}, ${w.userId}, ${w.instituteId}, ${kind}, ${what}, ${json(items)}, ${items.length}, ${json(answers)}, 1, ${wrong}, ${iso(at)}::timestamptz, ${minutes ? iso(at + minutes * 60_000) : null}::timestamptz, ${iso(at + took)}::timestamptz, ${result.right + result.wrong}, ${result.percent}, ${json(result)})`);
    items.forEach((x, i) => {
      const right = answers[i] === null ? null : answers[i] === x.a;
      const old = met.get(x.q);
      met.set(x.q, { times: (old?.times ?? 0) + 1, last: right, rights: (old?.rights ?? 0) + (right ? 1 : 0), at: at + took });
    });
  };

  for (const { week, topics, test } of CET_WEEKS) {
    const monday = w.begin + (week - 1) * 7 * DAY;
    if (monday > w.end) break;
    // Four short practices in a good week, fewer from somebody who struggles.
    topics.forEach((id, i) => {
      if (r() < 0.45 + w.start * 0.6) sit('practice', `topic:${id}`, drawPractice(pool.filter((q) => q.topicId === id), PRACTICE.questions, met, r), monday + (i + 0.35) * DAY, null, 0);
    });
    const at = monday + 5.4 * DAY;
    if (r() < 0.55 + w.start * 0.5) {
      const paper = test.kind === 'paper' ? paperById(test.id) : undefined;
      if (test.kind === 'subject') sit('test', `subject:${test.id}`, drawPaper(pool, { [test.id]: SUBJECT_TEST.questions }, met, r), at, SUBJECT_TEST.minutes, SUBJECT_TEST.wrong);
      else if (paper) sit('paper', paper.id, drawPaper(pool, paper.counts, met, r), at, paper.minutes, paper.wrong);
    }
    // A half paper every second Sunday, and the one the teacher has set.
    const half = paperById(CLASS_PAPER)!;
    if (week % 2 === 0 && r() < 0.8) sit('paper', half.id, drawPaper(pool, half.counts, met, r), monday + 6.4 * DAY, half.minutes, half.wrong);
  }
  if (r() < 0.6) {
    const half = paperById(CLASS_PAPER)!;
    sit('paper', half.id, drawPaper(pool, half.counts, met, r), w.end - 0.2 * DAY, half.minutes, half.wrong);
  }
  if (!attempts.length) return;
  await t.run(sql`insert into cet_attempts (id, user_id, institute_id, kind, what, items, size, answers, rev, wrong, started_at, ends_at, finished_at, answered, percent, result) values ${join(attempts)}`);
  await t.run(sql`insert into cet_met (user_id, question_id, topic_id, times, rights, last, last_at) select ${w.userId}, x.id, x.topic, x.times, x.rights, x.last, x.at from jsonb_to_recordset(${json(
    [...met].map(([id, m]) => ({ id, topic: by.get(id)!.topic_id, times: m.times, rights: m.rights, last: m.last, at: new Date(m.at).toISOString() })),
  )}) as x(id text, topic text, times int, rights int, last boolean, at timestamptz)`);
}
