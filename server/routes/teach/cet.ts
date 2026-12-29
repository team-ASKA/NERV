/** Written tests for the teacher: who took what, which topics and questions the class misses, and one attempt. */

import { Type } from 'typebox';
import { batchIn, inScope, scopeOf } from '../../access.js';
import { sql } from '../../db/index.js';
import { notFound } from '../../errors.js';
import type { AttemptRow } from '../../learning/cet.js';
import type { App, Services } from '../../services.js';
import { topicStanding } from '../../../shared/cet/engine.js';
import { CET_TOPICS, cetTopic } from '../../../shared/cet/topics.js';
import { PAST, pastView } from '../cet.js';
import { IdParams, InstituteQuery, Maybe, Uuid } from '../schemas.js';
import type * as V from '../../../shared/views.js';

export function teachCetRoutes(app: App, s: Services): void {
  const { db, cet } = s;
  const read = { gate: 'staff', limit: 'staffRead' } as const;

  app.get('/teach/cet', { config: read, schema: { querystring: Type.Object({ ...InstituteQuery.properties, batch: Maybe(Uuid) }) } }, async (req): Promise<V.TeachCet> => {
    const scope = await scopeOf(db, req);
    if (req.query.batch) await batchIn(db, scope, req.query.batch);
    const who = sql`m.role = 'student' and m.status in ('active','paused') and m.user_id is not null and ${inScope(scope)} ${req.query.batch ? sql`and m.batch_id = ${req.query.batch}` : sql``}`;
    const [people, papers, tallies, missed] = await Promise.all([
      db.many<{ id: string; user_id: string; name: string; batch_id: string | null }>(sql`select m.id, m.user_id, m.name, m.batch_id from members m where ${who} order by lower(m.name), m.id`),
      // Only what was taken here: an earlier institute's results are not this one's.
      db.many<Parameters<typeof pastView>[0] & { user_id: string }>(sql`
        select ${PAST} from (
          select a.*, row_number() over (partition by a.user_id order by a.finished_at desc) as n from cet_attempts a join members m on m.user_id = a.user_id and m.institute_id = a.institute_id
           where ${who} and a.finished_at is not null and a.kind <> 'practice') x where n <= 12 order by finished_at desc`),
      db.many<{ user_id: string; topic_id: string; right: number; wrong: number }>(sql`
        select k.user_id, k.topic_id, count(*) filter (where k.last)::int as "right", count(*) filter (where not k.last)::int as wrong
          from cet_met k join members m on m.user_id = k.user_id where ${who} group by 1, 2`),
      db.many<{ id: string; topic_id: string; text: string; options: string[]; answer: number; tried: number; wrong: number }>(sql`
        select q.id, q.topic_id, q.text, q.options, q.answer, x.tried, x.wrong from (
          select k.question_id, count(*)::int as tried, count(*) filter (where not k.last)::int as wrong
            from cet_met k join members m on m.user_id = k.user_id where ${who} and k.last is not null group by 1 having count(*) >= 3 and count(*) filter (where not k.last) * 2 >= count(*)) x
          join cet_questions q on q.id = x.question_id order by x.wrong::float8 / x.tried desc, x.wrong desc, q.id limit 12`),
    ]);
    const byPerson = new Map<string, typeof tallies>();
    for (const t of tallies) byPerson.set(t.user_id, [...(byPerson.get(t.user_id) ?? []), t]);
    const sum = (xs: Array<{ right: number; wrong: number }>) => xs.reduce((n, x) => ({ right: n.right + x.right, wrong: n.wrong + x.wrong }), { right: 0, wrong: 0 });
    const share = (x: { right: number; wrong: number }) => (x.right + x.wrong ? Math.round((x.right / (x.right + x.wrong)) * 100) : null);
    return {
      students: people.map((p) => {
        const own = byPerson.get(p.user_id) ?? [];
        const all = sum(own);
        return {
          id: p.id, name: p.name, batchId: p.batch_id, papers: papers.filter((a) => a.user_id === p.user_id).map(pastView), met: all.right + all.wrong, share: share(all),
          weak: own.filter((t) => topicStanding(t.right, t.wrong) === 'weak').sort((a, b) => b.wrong - a.wrong).slice(0, 4).map((t) => cetTopic(t.topic_id)?.name ?? t.topic_id),
        };
      }),
      topics: CET_TOPICS.map((t) => {
        const rows = tallies.filter((x) => x.topic_id === t.id && x.right + x.wrong > 0);
        const all = sum(rows);
        return { id: t.id, name: t.name, subject: t.subject, ...all, students: rows.length, weak: rows.filter((x) => topicStanding(x.right, x.wrong) === 'weak').length, percent: share(all) };
      }),
      missed: missed.map((q) => ({ id: q.id, topicId: q.topic_id, text: q.text, right: q.options[q.answer]!, tried: q.tried, wrong: q.wrong })),
    };
  });

  /** One finished test of a student, with every answer. */
  app.get('/teach/cet/attempts/:id', { config: read, schema: { params: IdParams, querystring: InstituteQuery } }, async (req): Promise<V.TeachCetAttempt> => {
    const scope = await scopeOf(db, req);
    const row = await db.one<AttemptRow & { member_id: string; member_name: string }>(sql`
      select a.*, m.id as member_id, m.name as member_name from cet_attempts a join members m on m.user_id = a.user_id and m.institute_id = a.institute_id
       where a.id = ${req.params.id} and a.finished_at is not null and m.role = 'student' and m.status <> 'left' and ${inScope(scope)}`);
    if (!row) throw notFound('That test');
    return { student: { id: row.member_id, name: row.member_name }, attempt: await cet.view(row) };
  });
}
