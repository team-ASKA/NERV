/**
 * The fair play check on the server: keeps what the student's device noticed,
 * and points a teacher at the interviews that are worth a question. It never
 * touches a mark.
 */

import { randomUUID } from 'node:crypto';
import { again, sql, type Db } from '../db/index.js';
import { PLAN_ROUNDS } from '../../shared/learning.js';
import type { Round } from '../../shared/rounds.js';
import { together, worthALook, type Notice, type NoticeKind, type Seen, type WatchLevel } from '../../shared/watch.js';
import type { FairPlayView } from '../../shared/views.js';

/** In one round. The page stops at 60, so more than this does not come from our page. */
const MOST = 100;
/** Closing the page and opening it again within this time is a reload. */
const RELOAD_S = 10;
/** Between "the page was left" and the end of the line, when the page is closed. */
const CLOSING_MS = 2_000;

export interface NewNotice {
  id: string;
  kind: NoticeKind;
  slot: number | null;
  /** Milliseconds into the round. */
  at: number;
  /** Null while it goes on. */
  seconds: number | null;
}

/** Stores a notice, or its end when it is there already. */
export async function saveNotice(db: Db, interviewId: string, round: Round, n: NewNotice): Promise<void> {
  await again(() => db.run(sql`
    insert into interview_notices (interview_id, id, round, kind, slot, at_ms, seconds)
    select ${interviewId}::uuid, ${n.id}::uuid, ${round}, ${n.kind}, ${n.slot}::int, ${Math.max(0, Math.round(n.at))}::int, ${n.seconds}::int
     where exists (select 1 from interview_notices where interview_id = ${interviewId} and id = ${n.id})
        or (select count(*) from interview_notices where interview_id = ${interviewId} and round = ${round}) < ${MOST}
    on conflict (interview_id, id) do update set seconds = coalesce(excluded.seconds, interview_notices.seconds)`));
}

/** What still goes on in rounds that are over, or were put away, ended when they did. */
const endOpen = (db: Db, interviewId: string, round?: Round) => db.run(sql`
  update interview_notices n set seconds = greatest(0, round((r.elapsed_ms - n.at_ms) / 1000.0))::int from interview_rounds r
   where r.interview_id = n.interview_id and r.round = n.round and n.interview_id = ${interviewId} and n.seconds is null ${round ? sql`and n.round = ${round}` : sql``}`);

/** The round is opened from another page than the one that was put away: in between, nobody watched. */
export async function noteAway(db: Db, interviewId: string, round: Round, at: { slot: number | null; elapsed: number; seconds: number }): Promise<void> {
  // A page that is closed or loaded again also says that it was left, a moment before. That is one thing, not two.
  await db.run(sql`delete from interview_notices where interview_id = ${interviewId} and round = ${round} and kind = 'left' and at_ms >= ${Math.round(at.elapsed) - CLOSING_MS}::int`);
  await endOpen(db, interviewId, round);
  if (at.seconds < RELOAD_S) return;
  await saveNotice(db, interviewId, round, { id: randomUUID(), kind: 'away', slot: at.slot, at: at.elapsed, seconds: Math.round(at.seconds) });
}

/** What the camera check saw is added to what it saw before in this round. */
export function addSeen(before: Seen | null, s: Seen): Seen {
  return together([before ?? { camera: s.camera, watched: 0, seen: 0, faced: 0 }, s]);
}

interface Kept {
  watch: WatchLevel | null;
  state: FairPlayView['state'] | null;
  rounds: Array<{ round: Round; watch: Seen | null }>;
  notices: Array<{ round: Round; kind: NoticeKind; slot: number | null; at_ms: number; seconds: number | null }>;
}

async function load(db: Db, interviewId: string): Promise<Kept | null> {
  return db.one<Kept>(sql`
    select i.watch, i.fair_play as state,
           (select coalesce(json_agg(json_build_object('round', r.round, 'watch', r.watch)), '[]') from interview_rounds r where r.interview_id = i.id) as rounds,
           (select coalesce(json_agg(json_build_object('round', n.round, 'kind', n.kind, 'slot', n.slot, 'at_ms', n.at_ms, 'seconds', n.seconds) order by n.at_ms), '[]') from interview_notices n where n.interview_id = i.id) as notices
      from interviews i where i.id = ${interviewId}`);
}

function judge(k: Kept): Omit<FairPlayView, 'state'> | null {
  if (!k.watch) return null;
  const notices: Notice[] = k.notices
    .map((n) => ({ kind: n.kind, round: n.round, question: n.slot === null ? null : n.slot + 1, at: n.at_ms, seconds: n.seconds ?? 0 }))
    .sort((a, b) => PLAN_ROUNDS.indexOf(a.round) - PLAN_ROUNDS.indexOf(b.round) || a.at - b.at);
  const camera = k.watch === 'camera' ? together(k.rounds.flatMap((r) => r.watch ?? [])) : null;
  return { watch: k.watch, camera, notices, look: worthALook(notices) };
}

/** A teacher should look when something stood out, or when the camera check should have run and did not. */
const stoodOut = (v: Pick<FairPlayView, 'camera' | 'look'>): boolean => v.look.length > 0 || (v.camera !== null && v.camera.camera !== 'on');

/** When an interview is closed. Said once: what a teacher has looked at stays looked at. */
export async function settleFairPlay(t: Db, interviewId: string): Promise<void> {
  await endOpen(t, interviewId);
  const k = await load(t, interviewId);
  const v = k && judge(k);
  if (v) await t.run(sql`update interviews set fair_play = ${stoodOut(v) ? 'look' : 'clear'} where id = ${interviewId} and fair_play is null`);
}

export async function readFairPlay(db: Db, interviewId: string): Promise<FairPlayView | null> {
  const k = await load(db, interviewId);
  const v = k && judge(k);
  return v ? { ...v, state: k.state ?? (stoodOut(v) ? 'look' : 'clear') } : null;
}

