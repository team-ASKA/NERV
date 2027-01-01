/** Psychometric (16PF + Maritime SJT) and 300-word AI-graded Essay Prep routes for students and teachers. */

import { Type } from 'typebox';
import { batchIn, inScope, scopeOf, who } from '../access.js';
import { json, sql } from '../db/index.js';
import { invalid, notFound } from '../errors.js';
import { block, line } from '../lib/contact.js';
import type { App, Services } from '../services.js';
import { countWords, ESSAY_PROMPTS, essayPromptById, rubricGradeEssay, type EssayBreakdown, type EssayFeedback } from '../../shared/essays.js';
import { PF_QUESTIONS, score16pf, scoreSjt, SJT_SCENARIOS, type PfResult, type SjtResult } from '../../shared/psychometric.js';
import { IdParams, InstituteQuery, Maybe, Text, Uuid } from './schemas.js';
import type * as V from '../../shared/views.js';

interface PfRow {
  id: string;
  user_id: string;
  institute_id: string | null;
  kind: '16pf' | 'sjt';
  scores: PfResult | SjtResult;
  overall: number;
  consistency: number | null;
  desirability_flag: boolean;
  summary: string;
  created_at: string;
}

interface EssayRow {
  id: string;
  user_id: string;
  institute_id: string | null;
  company: string | null;
  prompt_id: string;
  prompt_title: string;
  body: string;
  word_count: number;
  duration_sec: number;
  pasted: boolean;
  score: number;
  breakdown: EssayBreakdown;
  feedback: EssayFeedback;
  model_used: string;
  created_at: string;
}

const pfView = (r: PfRow): V.PsychometricAttemptView => ({
  id: r.id,
  kind: r.kind,
  overall: r.overall,
  consistency: r.consistency,
  desirabilityFlag: r.desirability_flag,
  summary: r.summary,
  scores: r.scores,
  createdAt: r.created_at,
});

const essayView = (r: EssayRow): V.EssayAttemptView => ({
  id: r.id,
  company: r.company,
  promptId: r.prompt_id,
  promptTitle: r.prompt_title,
  body: r.body,
  wordCount: r.word_count,
  durationSec: r.duration_sec,
  pasted: r.pasted,
  score: r.score,
  breakdown: r.breakdown,
  feedback: r.feedback,
  modelUsed: r.model_used,
  createdAt: r.created_at,
});

const clamp10 = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(10, Math.round(v))) : fallback;

function parseAiEssayGrade(raw: unknown): { breakdown: EssayBreakdown; feedback: EssayFeedback } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const summary = typeof r.summary === 'string' ? r.summary.trim() : '';
  const rewriteTip = typeof r.rewriteTip === 'string' ? r.rewriteTip.trim() : '';
  const strengths = Array.isArray(r.strengths) ? r.strengths.filter((x): x is string => typeof x === 'string' && x.trim().length > 3).slice(0, 4) : [];
  const improvements = Array.isArray(r.improvements) ? r.improvements.filter((x): x is string => typeof x === 'string' && x.trim().length > 3).slice(0, 4) : [];
  if (!summary || (!strengths.length && !improvements.length)) return null;
  const breakdown: EssayBreakdown = {
    structure: clamp10(r.structure, 6),
    relevance: clamp10(r.relevance, 6),
    grammar: clamp10(r.grammar, 6),
    maturity: clamp10(r.maturity, 6),
  };
  return {
    breakdown,
    feedback: {
      summary: summary.slice(0, 500),
      strengths: strengths.map((s) => s.trim().slice(0, 220)),
      improvements: improvements.map((s) => s.trim().slice(0, 220)),
      rewriteTip: (rewriteTip || improvements[0] || 'Keep your opening crisp and support each point with a specific habit.').slice(0, 320),
    },
  };
}

export function prepRoutes(app: App, s: Services): void {
  const { db, model, log } = s;

  // --- Student Psychometric (16PF & SJT) -------------------------------------

  app.get('/prep/psychometric', { config: { gate: 'learner', limit: 'read' } }, async (req): Promise<V.PsychometricHome> => {
    const rows = await db.many<PfRow>(sql`
      select id, user_id, institute_id, kind, scores, overall, consistency, desirability_flag, summary, created_at
        from psychometric_attempts
       where user_id = ${who(req).user.id}
       order by created_at desc limit 20`);
    return { attempts: rows.map(pfView) };
  });

  app.get('/prep/psychometric/:id', { config: { gate: 'account', limit: 'read' }, schema: { params: IdParams } }, async (req): Promise<{ attempt: V.PsychometricAttemptView }> => {
    const row = await db.one<PfRow>(sql`
      select id, user_id, institute_id, kind, scores, overall, consistency, desirability_flag, summary, created_at
        from psychometric_attempts
       where id = ${req.params.id} and user_id = ${who(req).user.id}`);
    if (!row) throw notFound('That psychometric report');
    return { attempt: pfView(row) };
  });

  app.post('/prep/psychometric', {
    config: { gate: 'learner', limit: 'write' },
    schema: {
      body: Type.Object({
        kind: Type.Union([Type.Literal('16pf'), Type.Literal('sjt')]),
        answers: Type.Record(Type.String(), Type.Union([Type.Integer({ minimum: 1, maximum: 5 }), Type.String({ minLength: 1, maxLength: 2 })])),
      }),
    },
  }, async (req, reply): Promise<{ attempt: V.PsychometricAttemptView }> => {
    const c = who(req);
    const { kind, answers } = req.body;
    let scores: PfResult | SjtResult;
    let overall = 0;
    let consistency: number | null = null;
    let desirabilityFlag = false;
    let summary = '';

    if (kind === '16pf') {
      const clean: Record<string, number> = {};
      for (const q of PF_QUESTIONS) {
        const v = answers[q.id];
        if (typeof v === 'number' && v >= 1 && v <= 5) clean[q.id] = v;
      }
      if (Object.keys(clean).length < 40) {
        throw invalid('Answer all 48 statements so your trait and consistency profile is accurate.', 'answers');
      }
      const res = score16pf(clean);
      scores = res;
      overall = res.overall;
      consistency = res.consistency;
      desirabilityFlag = res.desirabilityFlag;
      summary = res.summary;
    } else {
      const clean: Record<string, string> = {};
      for (const sc of SJT_SCENARIOS) {
        const v = answers[sc.id];
        if (typeof v === 'string' && ['a', 'b', 'c', 'd'].includes(v)) clean[sc.id] = v;
      }
      if (Object.keys(clean).length < SJT_SCENARIOS.length) {
        throw invalid('Choose a response for every shipboard scenario.', 'answers');
      }
      const res = scoreSjt(clean);
      scores = res;
      overall = res.overall;
      consistency = null;
      desirabilityFlag = res.unsafeCount > 0;
      summary = res.summary;
    }

    const row = await db.one<PfRow>(sql`
      insert into psychometric_attempts (user_id, institute_id, kind, answers, scores, overall, consistency, desirability_flag, summary)
      values (${c.user.id}, ${c.member?.institute_id ?? null}, ${kind}, ${json(answers)}, ${json(scores)}, ${overall}, ${consistency}, ${desirabilityFlag}, ${summary})
      returning id, user_id, institute_id, kind, scores, overall, consistency, desirability_flag, summary, created_at`);
    reply.status(201);
    return { attempt: pfView(row!) };
  });

  // --- Student 300-Word Essay Prep -------------------------------------------

  app.get('/prep/essays', { config: { gate: 'learner', limit: 'read' } }, async (req): Promise<V.EssayHome> => {
    const rows = await db.many<EssayRow>(sql`
      select id, user_id, institute_id, company, prompt_id, prompt_title, body, word_count, duration_sec, pasted, score, breakdown, feedback, model_used, created_at
        from essay_attempts
       where user_id = ${who(req).user.id}
       order by created_at desc limit 25`);
    return {
      prompts: ESSAY_PROMPTS.map((p) => ({ ...p, companies: [...p.companies] })),
      attempts: rows.map(essayView),
    };
  });

  app.get('/prep/essays/:id', { config: { gate: 'account', limit: 'read' }, schema: { params: IdParams } }, async (req): Promise<{ attempt: V.EssayAttemptView }> => {
    const row = await db.one<EssayRow>(sql`
      select id, user_id, institute_id, company, prompt_id, prompt_title, body, word_count, duration_sec, pasted, score, breakdown, feedback, model_used, created_at
        from essay_attempts
       where id = ${req.params.id} and user_id = ${who(req).user.id}`);
    if (!row) throw notFound('That essay');
    return { attempt: essayView(row) };
  });

  app.post('/prep/essays', {
    config: { gate: 'learner', limit: 'practice' },
    schema: {
      body: Type.Object({
        promptId: Text(80, 2),
        company: Maybe(Type.Union([Text(60), Type.Null()])),
        body: Text(8_000, 120),
        durationSec: Maybe(Type.Integer({ minimum: 0, maximum: 7_200 })),
        pasted: Maybe(Type.Boolean()),
      }),
    },
  }, async (req, reply): Promise<{ attempt: V.EssayAttemptView }> => {
    const c = who(req);
    const prompt = essayPromptById(req.body.promptId);
    if (!prompt) throw invalid('Choose an essay prompt from the list.', 'promptId');
    const cleanBody = block(req.body.body, 8_000);
    const wordsCount = countWords(cleanBody);
    if (wordsCount < 40) throw invalid('Write at least 40 words before grading (aim for 250-350 words).', 'body');
    const durationSec = req.body.durationSec ?? 0;
    const pasted = Boolean(req.body.pasted);

    const base = rubricGradeEssay(prompt, cleanBody, durationSec, pasted);
    let score = base.score;
    let breakdown = base.breakdown;
    let feedback = base.feedback;
    let modelUsed = 'rubric';

    if (model.ready) {
      try {
        const system = [
          'You are a senior Merchant Navy cadet sponsorship evaluator (Anglo-Eastern, SIMS/ESM, GEIMS, MSC, Fleet Management).',
          'Grade this 300-word sponsorship essay honestly, constructively, and concisely.',
          'Return ONLY JSON with keys: structure (1-10), relevance (1-10), grammar (1-10), maturity (1-10), summary (1-2 crisp sentences), strengths (array of 2-3 short bullets), improvements (array of 2-3 concrete bullets), rewriteTip (1 concrete sentence improving the candidate’s actual writing).',
          'Never invent facts the candidate did not write. Reward honesty, maritime understanding, and clear 250-350 word structure.',
        ].join(' ');
        const userPrompt = `Prompt: ${prompt.title}\nInstructions: ${prompt.prompt}\nWord count: ${wordsCount} (target ${prompt.targetMin}-${prompt.targetMax})\nPaste detected: ${pasted ? 'yes' : 'no'}\n\nCandidate essay:\n${cleanBody}`;
        const ai = await model.json(system, userPrompt, parseAiEssayGrade, {
          maxTokens: 480,
          temperature: 0.2,
          timeoutMs: 16_000,
          payer: { instituteId: c.member?.institute_id ?? null, userId: c.user.id },
        });
        breakdown = ai.value.breakdown;
        feedback = ai.value.feedback;
        score = Math.round(((breakdown.structure + breakdown.relevance + breakdown.grammar + breakdown.maturity) / 40) * 100);
        modelUsed = ai.model;
      } catch (err) {
        log.warn({ err }, 'AI essay grading fell back to deterministic rubric');
      }
    }

    const row = await db.one<EssayRow>(sql`
      insert into essay_attempts (
        user_id, institute_id, company, prompt_id, prompt_title, body, word_count, duration_sec, pasted, score, breakdown, feedback, model_used
      ) values (
        ${c.user.id}, ${c.member?.institute_id ?? null}, ${line(req.body.company ?? '', 60) || null}, ${prompt.id}, ${prompt.title},
        ${cleanBody}, ${wordsCount}, ${durationSec}, ${pasted}, ${score}, ${json(breakdown)}, ${json(feedback)}, ${modelUsed}
      )
      returning id, user_id, institute_id, company, prompt_id, prompt_title, body, word_count, duration_sec, pasted, score, breakdown, feedback, model_used, created_at`);
    reply.status(201);
    return { attempt: essayView(row!) };
  });

  // --- Teacher Overview of Psychometric & Essay Prep -------------------------

  app.get('/teach/prep/overview', {
    config: { gate: 'staff', limit: 'staffRead' },
    schema: { querystring: Type.Object({ ...InstituteQuery.properties, batch: Maybe(Uuid) }) },
  }, async (req): Promise<V.TeachPrepOverview> => {
    const scope = await scopeOf(db, req);
    if (req.query.batch) await batchIn(db, scope, req.query.batch);
    const filter = sql`m.role = 'student' and m.status in ('active','paused') and m.user_id is not null and ${inScope(scope)} ${req.query.batch ? sql`and m.batch_id = ${req.query.batch}` : sql``}`;

    const [pfRows, essayRows] = await Promise.all([
      db.many<{ id: string; member_id: string | null; name: string; kind: '16pf' | 'sjt'; overall: number; consistency: number | null; desirability_flag: boolean; summary: string; created_at: string }>(sql`
        select p.id, m.id as member_id, m.name, p.kind, p.overall, p.consistency, p.desirability_flag, p.summary, p.created_at
          from psychometric_attempts p
          join members m on m.user_id = p.user_id and m.institute_id = p.institute_id
         where ${filter}
         order by p.created_at desc limit 60`),
      db.many<{ id: string; member_id: string | null; name: string; prompt_title: string; company: string | null; word_count: number; score: number; pasted: boolean; created_at: string }>(sql`
        select e.id, m.id as member_id, m.name, e.prompt_title, e.company, e.word_count, e.score, e.pasted, e.created_at
          from essay_attempts e
          join members m on m.user_id = e.user_id and m.institute_id = e.institute_id
         where ${filter}
         order by e.created_at desc limit 60`),
    ]);

    return {
      psychometric: pfRows.map((r) => ({
        id: r.id, memberId: r.member_id, studentName: r.name, kind: r.kind, overall: r.overall,
        consistency: r.consistency, desirabilityFlag: r.desirability_flag, summary: r.summary, createdAt: r.created_at,
      })),
      essays: essayRows.map((r) => ({
        id: r.id, memberId: r.member_id, studentName: r.name, promptTitle: r.prompt_title, company: r.company,
        wordCount: r.word_count, score: r.score, pasted: r.pasted, createdAt: r.created_at,
      })),
    };
  });
}
