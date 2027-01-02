/**
 * One step of a planned interview: save the answer, work out what comes next
 * from what is stored, and say it. Typed and spoken answers both run through
 * here, so they cannot behave differently.
 *
 * Whatever is saved here may be saved twice without harm, so a database that
 * restarts in the middle of an interview costs a pause and not an answer.
 */

import { randomUUID } from 'node:crypto';
import type { Model } from '../ai/llm.js';
import { again, isUniqueViolation, json, sql, type Db } from '../db/index.js';
import type { Payer } from '../lib/usage.js';
import { ROUND_COPY, type Round } from '../../shared/rounds.js';
import { planRounds, roundTitle } from '../../shared/learning.js';
import type { Panelist } from '../../shared/panel.js';
import {
  BRIDGES, COMING_BACK, INTRO_BRIDGE, INTRO_PROMPT, ReplyReader, askedBy, leadIn, nextMove, plannedSystemPrompt, plannedUserPrompt, remarkOf, type NextMove, type Purpose, type StoredTurn,
} from '../../shared/plannedTurn.js';
import type { Seen } from '../../shared/watch.js';
import { doneRounds, interviewTurns, type InterviewRow } from './interviews.js';

export type Ask = Extract<NextMove, { type: 'ask' | 'intro' }>;

/** Words to speak. `fixed` wording is always the same, so its audio is worth keeping. */
export interface Piece {
  text: string;
  fixed: boolean;
  /** Who says it. Aria when nothing is said. */
  by?: Panelist;
  /** The remark on the last answer is over: a pause goes before this. */
  opens?: true;
  /** The question itself. */
  ask?: true;
}

export type Outcome =
  | { type: 'said'; text: string; slot: number | null; kind: 'main' | 'followup' | null; purpose: Purpose | null; degraded: boolean }
  /** Nothing left to ask in this round. */
  | { type: 'over' }
  /** The model stopped inside its own follow-up. Nothing is saved; ask again. */
  | { type: 'broken' };

/** The last sentence asks for something without a question mark. */
const REQUEST = /(?:^|[.!]\s+)(?:now |please |so |then |but |and )*(?:explain|describe|tell|give|name|state|think|try|say|list|show|walk|talk|compare|imagine|consider|start|begin|go on|go ahead|have a go|continue)\b[^.!?]*[.!]?\s*$/i;

export const clean = (t: string): string => t.replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/[\u2010\u2011]/g, '-').replace(/[*_#`]/g, '');

export class RoundState {
  constructor(
    readonly interview: InterviewRow,
    readonly round: Round,
    public turns: StoredTurn[],
    readonly done: Set<string>,
  ) {}

  get spec() {
    return this.interview.plan.rounds[this.round]!;
  }
  get order(): Round[] {
    return planRounds(this.interview.plan);
  }
  get isDone(): boolean {
    return this.done.has(this.round);
  }
  get nextRound(): Round | null {
    return this.order.find((r) => r !== this.round && !this.done.has(r)) ?? null;
  }
  get title(): string {
    return roundTitle(this.interview.plan, this.round, ROUND_COPY[this.round].title);
  }
  /** Whose question is open. At the start, whoever asks the first. */
  get speaker(): Panelist {
    return askedBy(this.spec.slots, [...this.turns].reverse().find((t) => t.role === 'interviewer')?.slot);
  }
  /** Everybody who speaks in this round. */
  get people(): Panelist[] {
    return [...new Set<Panelist>([...(this.round === 'panel' ? ['hr' as const] : []), ...this.spec.slots.map((s) => s.by ?? 'hr')])];
  }

  static async load(db: Db, interview: InterviewRow, round: Round): Promise<RoundState> {
    const [turns, done] = await Promise.all([interviewTurns(db, interview.id, round), doneRounds(db, interview.id)]);
    return new RoundState(interview, round, turns, done);
  }

  /** Whether this round opens by asking the student to introduce themselves before Question 1. */
  get hasIntro(): boolean {
    return this.order[0] === this.round && this.interview.plan.kind !== 'retake' && this.spec.slots[0]?.topicId !== 'hr.introduction';
  }

  /** What this turn says about the answer before it, without what it asks. */
  remark(t: StoredTurn): string {
    return remarkOf(t.text, t.slot === null ? INTRO_PROMPT : t.kind === 'main' || t.purpose === 'return' ? this.spec.slots[t.slot]?.question : null);
  }

  /** The turn an answer would become, or null when no question is open. */
  answer(turnId: string, text: string): StoredTurn | null {
    const last = this.turns[this.turns.length - 1];
    if (this.isDone || last?.role !== 'interviewer') return null;
    return { turnId, seq: last.seq + 1, role: 'candidate', text, slot: last.slot, kind: null };
  }

  /** `roomy`: there is time for a question more than planned. */
  move(turns: readonly StoredTurn[] = this.turns, roomy = true): NextMove {
    return this.isDone ? { type: 'round_over' } : nextMove(this.spec, turns, roomy, this.hasIntro);
  }
}

/**
 * What the interviewer says next. The model only reacts; the approved question
 * is added word for word. If the model fails, the question is asked anyway.
 */
export async function* respond(
  model: Model, st: RoundState, turns: readonly StoredTurn[], move: Ask, o: { signal?: AbortSignal; payer?: Payer | null },
): AsyncGenerator<Piece, Outcome> {
  const { slots } = st.spec;
  const { plan } = st.interview;
  const last = turns[turns.length - 1];
  /** Whoever asked reacts to the answer. The next question may be somebody else's. */
  const by = askedBy(slots, last?.slot);
  let full = '';
  let degraded = false;
  let purpose: Purpose | null = null;
  const piece = (raw: string, fixed: boolean, who: Panelist = by): Piece | null => {
    const text = clean(raw);
    if (!text) return null;
    full += text;
    return { text, fixed, by: who };
  };
  const space = () => {
    const gap = full && !/\s$/.test(full) ? ' ' : '';
    full += gap;
    return gap;
  };

  if (move.type === 'intro') {
    const who: Panelist = plan.kind === 'panel' ? 'hr' : (slots[0]?.by ?? 'hr');
    yield piece(leadIn(true, st.title, plan.kind, who), true, who)!;
    const gap = space();
    yield { text: gap + piece(INTRO_PROMPT, true, who)!.text, fixed: true, by: who, ask: true, opens: true };
    return { type: 'said', text: full.trim(), slot: null, kind: null, purpose: null, degraded: false };
  }

  const next = slots[move.slot] ?? (move.back === undefined ? undefined : slots[move.back]);
  const nextBy = next?.by ?? 'hr';

  if (!turns.length) {
    // Nothing to react to, so no model and no wait.
    yield piece(leadIn(st.order[0] === st.round, st.title, plan.kind, nextBy), true, plan.kind === 'panel' ? 'hr' : nextBy)!;
  } else {
    const reply = new ReplyReader(move.mayFollowUp, move.mayGoDeeper, Boolean(move.clarify));
    try {
      const prompt = plannedUserPrompt({ plan, round: st.round, courseId: st.interview.course ?? undefined, turns, move });
      for await (const delta of model.stream(plannedSystemPrompt(plan.style, by, plan.company), prompt, { maxTokens: 180, temperature: 0.78, signal: o.signal, payer: o.payer })) {
        const p = piece(reply.push(delta), false);
        if (p) yield p;
      }
      const p = piece(reply.end(), false);
      if (p) yield p;
      purpose = full.trim() ? reply.purpose : null;
    } catch (err) {
      if (o.signal?.aborted) throw err;
      degraded = true;
      if (reply.followedUp && full.trim()) return { type: 'broken' };
    }
  }

  if (purpose) {
    // Some follow-ups are requests: "Explain that once more."
    if (!full.includes('?') && !REQUEST.test(full)) {
      yield piece(purpose === 'clarify' ? ' Does that make sense? Go ahead whenever you are ready.' : ' Can you tell me more about that?', true)!;
    }
    return { type: 'said', text: full.trim(), slot: last?.slot ?? Math.max(0, move.slot - 1), kind: 'followup', purpose, degraded };
  }
  if (!next) return { type: 'over' };
  const back = slots[move.slot] ? undefined : move.back;
  if (back !== undefined) {
    const gap = space();
    yield { ...piece(COMING_BACK[turns.some((t) => t.purpose === 'return') ? 1 : 0], true, nextBy)!, text: gap + COMING_BACK[turns.some((t) => t.purpose === 'return') ? 1 : 0], opens: true };
  } else if (turns.length && full.trim() && by === nextBy) {
    // Somebody else's voice says by itself that something new begins.
    const bridge = last?.slot === null ? INTRO_BRIDGE : BRIDGES[move.slot % BRIDGES.length]!;
    const gap = space();
    yield { text: gap + piece(bridge, true, nextBy)!.text, fixed: true, by: nextBy, opens: true };
  }
  const opens = back === undefined && (by !== nextBy || !turns.length);
  const gap = space();
  // Something out of the student's own form is in it: that is not kept as a recording.
  yield { text: gap + piece(next.question, true, nextBy)!.text, fixed: !next.personal, by: nextBy, ask: true, ...(opens ? { opens: true } : {}) };
  if (back !== undefined) return { type: 'said', text: full.trim(), slot: back, kind: 'followup', purpose: 'return', degraded };
  return { type: 'said', text: full.trim(), slot: move.slot, kind: 'main', purpose: null, degraded };
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

export interface TurnExtra {
  input?: 'voice' | 'typed';
  timing?: Record<string, number>;
}

/** True when it is on the record, also from an earlier try. False when something else has taken its place in the conversation. */
export async function saveTurn(db: Db, interviewId: string, round: Round, t: StoredTurn, x: TurnExtra = {}): Promise<boolean> {
  try {
    const n = await db.run(sql`insert into interview_turns (id, interview_id, round, seq, role, text, slot, kind, purpose, mood, input, timing)
      values (${t.turnId}, ${interviewId}, ${round}, ${t.seq}, ${t.role}, ${t.text}, ${t.slot}, ${t.kind}, ${t.purpose ?? null}, ${t.mood ? json(t.mood) : null}, ${x.input ?? null}, ${x.timing ? json(x.timing) : null})
      on conflict (id) do nothing`);
    return n > 0 || Boolean(await db.one(sql`select 1 as ok from interview_turns where id = ${t.turnId} and interview_id = ${interviewId} and round = ${round} and seq = ${t.seq}`));
  } catch (err) {
    if (isUniqueViolation(err)) return false;
    throw err;
  }
}

/** Saves an answer. The first real question answer makes the interview count toward the daily limit. */
export async function saveAnswer(db: Db, st: RoundState, turn: StoredTurn, x: TurnExtra): Promise<boolean> {
  const saved = await again(() => db.tx(async (t) => {
    // No row: the account was deleted, or the interview was closed elsewhere.
    const open = turn.slot === null
      ? await t.one(sql`update interviews set updated_at = now() where id = ${st.interview.id} and status = 'active' returning id`)
      : await t.one(sql`update interviews set counted_at = coalesce(counted_at, now()), updated_at = now() where id = ${st.interview.id} and status = 'active' returning id`);
    if (!open) throw new InterviewClosed();
    return saveTurn(t, st.interview.id, st.round, turn, x);
  }));
  if (saved) st.turns = [...st.turns, turn];
  return saved;
}

/** Replaces an answer the student went on with, as long as nothing has been said after it. False when it was never saved. */
export async function reviseAnswer(db: Db, st: RoundState, turn: StoredTurn): Promise<boolean> {
  const n = await again(() => db.run(sql`update interview_turns t set text = ${turn.text}, mood = ${turn.mood ? json(turn.mood) : null} where t.id = ${turn.turnId} and t.interview_id = ${st.interview.id} and t.role = 'candidate'
    and not exists (select 1 from interview_turns later where later.interview_id = t.interview_id and later.round = t.round and later.seq > t.seq)`));
  if (n) st.turns = [...st.turns.filter((t) => t.turnId !== turn.turnId), turn];
  return n > 0;
}

export class InterviewClosed extends Error {
  constructor() {
    super('That interview is already finished.');
  }
}

/** What a dropped connection leaves behind, so that the student can go on from there. */
export interface Half {
  /** The page that was speaking, and the number of the next packet of sound expected from it. */
  tab: string;
  got: number;
  /** The question being answered, and the words so far. */
  question?: string;
  text?: string;
}

export async function saveRound(db: Db, st: RoundState, status: 'active' | 'complete', elapsedMs: number | null, half: Half | null = null, watch: Seen | null = null): Promise<void> {
  const ms = elapsedMs === null ? null : Math.min(3_600_000, Math.max(0, Math.round(elapsedMs)));
  await again(() => db.run(sql`insert into interview_rounds (interview_id, round, status, elapsed_ms, half, watch) values (${st.interview.id}, ${st.round}, ${status}, ${ms ?? 0}, ${half ? json(half) : null}, ${watch ? json(watch) : null})
    on conflict (interview_id, round) do update set status = case when interview_rounds.status = 'complete' then 'complete' else excluded.status end, half = excluded.half, watch = coalesce(excluded.watch, interview_rounds.watch),
      elapsed_ms = ${ms === null ? sql`interview_rounds.elapsed_ms` : sql`greatest(interview_rounds.elapsed_ms, excluded.elapsed_ms)`}, updated_at = now()`));
  if (status === 'complete') st.done.add(st.round);
  const next = status === 'complete' ? st.nextRound : st.round;
  await again(() => db.run(sql`update interviews set updated_at = now() ${next ? sql`, current_round = ${next}` : sql``} where id = ${st.interview.id}`));
}

export async function saveSaid(db: Db, st: RoundState, said: Extract<Outcome, { type: 'said' }>, x: TurnExtra = {}): Promise<StoredTurn | null> {
  const turn: StoredTurn = { turnId: randomUUID(), seq: (st.turns[st.turns.length - 1]?.seq ?? 0) + 1, role: 'interviewer', text: said.text, slot: said.slot, kind: said.kind, purpose: said.purpose };
  if (!(await again(() => saveTurn(db, st.interview.id, st.round, turn, x)))) return null;
  st.turns = [...st.turns, turn];
  return turn;
}
