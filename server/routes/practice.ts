/** One question at a time, marked at once. */

import { Type } from 'typebox';
import { who, type Caller } from '../access.js';
import { sql } from '../db/index.js';
import { conflict, invalid, notFound } from '../errors.js';
import { settleAssignments } from '../learning/assignments.js';
import { courseIdOf, weekOf } from '../learning/interviews.js';
import { isMistake, lastMarks, loadMastery, rebuildLearner, type MarkRow } from '../learning/record.js';
import { MARKING_RULES, parseJudgement, quoted, settle } from '../learning/reports.js';
import { PRACTICE_EVERY, loadIdeas, loadMind, think, unread } from '../learning/mind.js';
import { stateOf } from '../../shared/graph.js';
import { loadForm } from '../learning/form.js';
import { block } from '../lib/contact.js';
import { DAY } from '../lib/time.js';
import type { App, Services } from '../services.js';
import { COURSE_WEEKS, MARK_LABELS, courseTopics, standing, topicById, type BankQuestion } from '../../shared/learning.js';
import { fillIn } from '../../shared/form.js';
import { Maybe, Text, Uuid } from './schemas.js';
import type * as V from '../../shared/views.js';

const SYSTEM = `You mark one spoken practice answer from a student in India preparing for merchant navy sponsorship interviews.

${MARKING_RULES}

Reply with one JSON object and nothing else: {"mark": 0, "reason": "one or two sentences: what was right, what was missing", "better": "a better answer they could say aloud, 2 to 4 sentences. For a personal question give a structure using only facts they said, with blanks to fill", "unsafe": false, "quote": "the student's own words that decided the mark, copied exactly, one passage of 4 to 25 words, or empty"}`;

const result = (m: Pick<MarkRow, 'id' | 'mark' | 'reason' | 'better' | 'unsafe'>) => ({
  id: m.id, mark: m.mark, label: m.mark === null ? '' : MARK_LABELS[m.mark]!, reason: m.reason, better: m.better, unsafe: m.unsafe,
});

export function practiceRoutes(app: App, s: Services): void {
  const { db, content, model, clips } = s;

  /** A question in this student's course, in the words they hear, or not found. */
  async function ownQuestion(c: Caller, id: string): Promise<BankQuestion & { personal: boolean }> {
    const q = (await content.bank()).find((x) => x.id === id);
    if (!q || !courseTopics(courseIdOf(c)).some((t) => t.id === q.topicId)) throw notFound('That question');
    const filled = fillIn(q.text, q.text.includes('{') ? (await loadForm(db, c.user.id)).form : null);
    if (!filled) throw notFound('That question');
    return { ...q, ...filled };
  }

  app.get('/practice', {
    config: { gate: 'learner' },
    schema: { querystring: Type.Object({ topic: Maybe(Text(80)), skip: Maybe(Text(120)), mode: Maybe(Type.Literal('mistakes')) }) },
  }, async (req): Promise<{ question: V.PracticeQuestion | null; left: number }> => {
    const c = who(req);
    const { topic, skip, mode } = req.query;
    const [all, mastery, last, { form }, mind, ideas] = await Promise.all([content.bank(), loadMastery(db, c.user.id), lastMarks(db, c.user.id), loadForm(db, c.user.id), loadMind(db, c.user.id), loadIdeas(db, c.user.id)]);
    const focus = new Set(mind?.focus.map((f) => f.topicId));
    // Questions with a blank in them are for those whose form fills it. Without a room there is no company to ask about.
    const bank = all.flatMap((q) => {
      const filled = fillIn(q.text, form);
      return filled ? [{ ...q, text: filled.text }] : [];
    });
    const allowed = new Set(courseTopics(courseIdOf(c)).map((t) => t.id));
    const theme = new Set(COURSE_WEEKS.find((w) => w.week === weekOf(c))?.topics ?? []);
    const now = Date.now();

    const scored = bank
      .filter((q) => allowed.has(q.topicId) && q.id !== skip && (!topic || q.topicId === topic))
      .filter((q) => mode !== 'mistakes' || isMistake(last.get(q.id)))
      .map((q) => {
        const m = mastery.get(q.topicId);
        const seen = last.get(q.id);
        const age = seen ? (now - Date.parse(seen.at)) / DAY : null;
        // Lower is sooner.
        let cost = Math.abs(q.level - (m?.level ?? 1)) + Math.random();
        if (age !== null) cost += age < 1 ? 20 : isMistake(seen) ? 1 : age < 14 ? 8 : 3;
        if (!topic && mode !== 'mistakes') {
          const due = m?.dueAt && Date.parse(m.dueAt) <= now;
          if (due && topicById(q.topicId)?.safety && m!.score < 0.5) cost -= 5;
          else if (due) cost -= 2.5;
          if (theme.has(q.topicId)) cost -= 2;
          if (focus.has(q.topicId)) cost -= 4;
          if (standing(m) === 'weak') cost -= 2;
        }
        return { q, cost, before: seen?.mark ?? null };
      })
      .sort((x, y) => x.cost - y.cost);
    const best = scored[0];
    const gap = best && ideas.find((i) => i.topic_id === best.q.topicId && !i.dismissed && stateOf(i.strength) !== 'solid');
    return {
      question: best ? { id: best.q.id, topicId: best.q.topicId, topic: topicById(best.q.topicId)!.name, text: best.q.text, level: best.q.level, lastMark: best.before, remember: gap ? gap.note : null } : null,
      left: scored.length,
    };
  });

  /** The question read aloud, in the same packed form the interview uses. */
  app.get('/practice/questions/:questionId/audio', { config: { gate: 'learner', limit: 'speech' }, schema: { params: Type.Object({ questionId: Text(120, 3) }) } }, async (req, reply) => {
    const c = who(req);
    const q = await ownQuestion(c, req.params.questionId);
    const audio = await clips.whole(q.text, { userId: c.user.id, instituteId: c.member?.institute_id ?? null }, q.personal);
    return reply.header('cache-control', 'private, max-age=86400').type('application/octet-stream').send(audio);
  });

  app.post('/practice', {
    config: { gate: 'learner', limit: 'practice' },
    schema: { body: Type.Object({ attemptId: Uuid, questionId: Text(120, 3), answer: Text(8_000, 1) }) },
  }, async (req): Promise<V.PracticeResult> => {
    const c = who(req);
    const uid = c.user.id;
    const said = block(req.body.answer, 6_000);
    if (!said) throw invalid('Say or type an answer first.', 'answer');
    const old = await db.one<MarkRow>(sql`select * from answer_marks where id = ${req.body.attemptId}`);
    if (old) {
      // The reply got lost and the browser asked again.
      if (old.user_id !== uid) throw conflict('That attempt is not valid.');
      return result(old);
    }
    const q = await ownQuestion(c, req.body.questionId);
    const recent = await db.one(sql`select 1 as ok from answer_marks where user_id = ${uid} and question_id = ${q.id} and created_at > now() - interval '1 day' limit 1`);
    const { value } = await model.json(
      SYSTEM,
      `TOPIC: ${topicById(q.topicId)!.name}\nAPPROVED QUESTION: ${q.text}\nMARKING POINTS: ${q.key || 'A specific, honest, well organised answer.'}\n<answer>\n${quoted(said)}\n</answer>`,
      parseJudgement,
      { maxTokens: 700, timeoutMs: 25_000, payer: { userId: uid, instituteId: c.member?.institute_id ?? null } },
    );
    const j = settle(value, [said]);
    // They have just been shown the model answer; a repeat proves memory, not learning.
    const counts = !recent;
    await db.run(sql`
      insert into answer_marks (id, user_id, institute_id, source, round, topic_id, question_id, question, answer, better, mark, reason, unsafe, ai_mark, ai_reason, ai_unsafe, quote, counts)
      values (${req.body.attemptId}, ${uid}, ${c.member?.institute_id ?? null}, 'practice', ${q.round}, ${q.topicId}, ${q.id}, ${q.text}, ${said}, ${j.better},
        ${j.mark}, ${j.reason}, ${j.unsafe}, ${j.mark}, ${j.reason}, ${j.unsafe}, ${j.quote}, ${counts})
      on conflict (id) do nothing`);
    await rebuildLearner(db, uid);
    await settleAssignments(db, uid);
    if ((await unread(db, uid)) >= PRACTICE_EVERY) {
      await think(db, uid);
      s.jobs.kick();
    }
    const m = (await loadMastery(db, uid)).get(q.topicId);
    return { ...result({ id: req.body.attemptId, ...j }), points: q.key, standing: standing(m), counted: counts };
  });
}
