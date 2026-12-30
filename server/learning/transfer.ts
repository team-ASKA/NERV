/** Moves reviewed teaching content between databases, such as from a laptop to the live site. */

import { json, sql, type Db } from '../db/index.js';
import { cetTopic } from '../../shared/cet/topics.js';
import { companyById } from '../../shared/companies.js';
import { TOPICS } from '../../shared/learning.js';
import { cleanLesson, type LessonContent } from '../../shared/lessons.js';

interface QuestionItem {
  id: string;
  topic_id: string;
  round: string;
  level: number;
  text: string;
  key: string;
  source: string;
  /** Missing in files made before there were company rooms. */
  companies?: string[];
  seen_on?: string | null;
  status: 'approved' | 'rejected';
  version: number;
  reviewed_at: string | null;
}
/** A question of the written test. */
interface TestItem {
  id: string;
  topic_id: string;
  level: number;
  text: string;
  options: string[];
  answer: number;
  solution: string;
  family: string;
  source: string;
  status: 'approved' | 'rejected';
  version: number;
  reviewed_at: string | null;
}
interface LessonItem {
  topic_id: string;
  content: LessonContent;
  source: 'ai' | 'person';
  status: 'draft' | 'approved';
  version: number;
  updated_at: string;
}
export interface ContentFile {
  format: 'nerv-content-1';
  questions: QuestionItem[];
  lessons: LessonItem[];
  /** Missing in files made before there was a written test. */
  tests?: TestItem[];
}

export async function exportContent(db: Db): Promise<ContentFile> {
  return {
    format: 'nerv-content-1',
    questions: await db.many<QuestionItem>(sql`select id, topic_id, round, level, text, key, source, companies, seen_on, status, version, reviewed_at from questions where status in ('approved','rejected') order by id`),
    lessons: await db.many<LessonItem>(sql`select topic_id, content, source, status, version, updated_at from lessons order by topic_id`),
    tests: await db.many<TestItem>(sql`select id, topic_id, level, text, options, answer, solution, family, source, status, version, reviewed_at from cet_questions where status in ('approved','rejected') order by id`),
  };
}

/** The more recent decision wins, so nothing reviewed here since is undone. */
export async function importContent(db: Db, f: ContentFile) {
  if (f?.format !== 'nerv-content-1' || !Array.isArray(f.questions) || !Array.isArray(f.lessons)) throw new Error('That file was not made by content-export.');
  const topics = new Map(TOPICS.map((t) => [t.id, t]));
  const out = { questions: 0, questionsKept: 0, tests: 0, testsKept: 0, lessons: 0, lessonsKept: 0 };
  await db.tx(async (t) => {
    for (const q of f.questions) {
      const topic = topics.get(q.topic_id);
      if (!topic || !['approved', 'rejected'].includes(q.status) || typeof q.text !== 'string' || !(q.level >= 1 && q.level <= 3)) continue;
      const companies = Array.isArray(q.companies) ? q.companies.filter((c) => companyById(c)) : [];
      const n = await t.run(sql`
        insert into questions (id, topic_id, round, level, text, key, source, companies, seen_on, status, version, reviewed_at) values
          (${q.id}, ${topic.id}, ${topic.round}, ${q.level}, ${q.text}, ${q.key ?? ''}, ${q.source ?? 'person'}, ${companies}, ${q.seen_on ?? null}, ${q.status}, ${q.version ?? 1}, ${q.reviewed_at})
        on conflict (id) do update set level = excluded.level, text = excluded.text, key = excluded.key, companies = excluded.companies, seen_on = excluded.seen_on, status = excluded.status,
          version = greatest(questions.version, excluded.version) + 1, reviewed_at = excluded.reviewed_at, reviewed_by = null, updated_at = now()
          where questions.reviewed_at is null or excluded.reviewed_at > questions.reviewed_at`);
      if (n) out.questions += 1;
      else out.questionsKept += 1;
    }
    for (const q of Array.isArray(f.tests) ? f.tests : []) {
      const topic = cetTopic(q.topic_id);
      const four = Array.isArray(q.options) && q.options.length === 4 && q.options.every((o) => typeof o === 'string' && o);
      if (!topic || !four || !['approved', 'rejected'].includes(q.status) || typeof q.text !== 'string' || !(q.level >= 1 && q.level <= 3) || !(q.answer >= 0 && q.answer <= 3)) continue;
      const n = await t.run(sql`
        insert into cet_questions (id, topic_id, subject, level, text, options, answer, solution, family, source, status, version, reviewed_at) values
          (${q.id}, ${topic.id}, ${topic.subject}, ${q.level}, ${q.text}, ${json(q.options)}, ${q.answer}, ${q.solution ?? ''}, ${q.family ?? q.id}, ${q.source ?? 'person'}, ${q.status}, ${q.version ?? 1}, ${q.reviewed_at})
        on conflict (id) do update set level = excluded.level, text = excluded.text, options = excluded.options, answer = excluded.answer, solution = excluded.solution, status = excluded.status,
          version = greatest(cet_questions.version, excluded.version) + 1, reviewed_at = excluded.reviewed_at, reviewed_by = null, updated_at = now()
          where cet_questions.reviewed_at is null or excluded.reviewed_at > cet_questions.reviewed_at`);
      if (n) out.tests += 1;
      else out.testsKept += 1;
    }
    for (const l of f.lessons) {
      const content = cleanLesson(l.content);
      if (!topics.has(l.topic_id) || !content) continue;
      const n = await t.run(sql`
        insert into lessons (topic_id, content, source, status, version) values (${l.topic_id}, ${json(content)}, ${l.source === 'person' ? 'person' : 'ai'}, ${l.status === 'approved' ? 'approved' : 'draft'}, ${l.version ?? 1})
        on conflict (topic_id) do update set content = excluded.content, source = excluded.source, status = excluded.status, version = greatest(lessons.version, excluded.version) + 1, updated_at = now()
          where lessons.updated_at < ${l.updated_at}::timestamptz`);
      if (n) out.lessons += 1;
      else out.lessonsKept += 1;
    }
  });
  return out;
}

/**
 * Approves every draft at once, after somebody has read them away from this site. Nobody signed in for it, so no name
 * stands beside a question: the log says on whose word it was done. Rejected ones, and ones without marking points, stay.
 */
export const approveAll = (db: Db, onTheWordOf: string): Promise<{ questions: number; tests: number; left: number }> =>
  db.tx(async (t) => {
    const q = await t.many(sql`update questions set status = 'approved', reviewed_at = now(), updated_at = now() where status = 'draft' and length(trim(key)) > 0 returning id`);
    const c = await t.many(sql`update cet_questions set status = 'approved', reviewed_at = now(), updated_at = now() where status = 'draft' returning id`);
    for (const [action, count] of [['question.approved', q.length], ['cet.approved', c.length]] as const)
      if (count) await t.run(sql`insert into audit_log (actor_name, action, detail) values ('Command line', ${action}, ${json({ count, onTheWordOf })})`);
    const left = await t.one<{ n: number }>(sql`select count(*)::int as n from questions where status = 'draft'`);
    return { questions: q.length, tests: c.length, left: left!.n };
  });
