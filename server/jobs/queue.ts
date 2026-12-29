/**
 * Background work, kept in the database so a restart loses nothing. Any number
 * of processes can take jobs: a claimed row is skipped by the others.
 */

import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { again, isAway, json, sql, type Db } from '../db/index.js';
import { recordError } from '../lib/problems.js';

export interface Job {
  id: string;
  kind: string;
  key: string;
  payload: Record<string, unknown>;
  attempt: number;
  max_attempts: number;
  run_id: string;
}

export type Handler = (job: Job, stillMine: () => Promise<boolean>) => Promise<void>;

/** `soon` is for work somebody is about to need. It has places of its own, so it never waits behind a class's reports. */
export type Lane = 'soon' | 'whenever';
const SOON_AT_ONCE = 3;
/** Each wait is twice the one before, from 15 seconds. Ten attempts outlast two hours of a provider being down. */
const ATTEMPTS: Record<string, number> = { report: 10 };
const WAIT_SECONDS = 15;

/** A run that has not been heard from for this long has died. */
const DEAD_SECONDS = 120;
const BEAT_MS = 20_000;

/** Queue once. Queueing the same kind and key again does nothing, unless `again` restarts a finished one. */
export async function enqueue(db: Db, kind: string, key: string, payload: Record<string, unknown> = {}, o: { again?: boolean } = {}): Promise<void> {
  await db.run(sql`
    insert into jobs (kind, key, payload, max_attempts) values (${kind}, ${key}, ${json(payload)}, ${ATTEMPTS[kind] ?? 3})
    on conflict (kind, key) do ${o.again
      ? sql`update set status = 'queued', attempt = 0, available_at = now(), last_error = null, payload = excluded.payload, updated_at = now() where jobs.status in ('done','failed')`
      : sql`nothing`}`);
}

interface Places {
  kinds: string[];
  running: number;
  places: number;
}

export class Jobs {
  private readonly handlers = new Map<string, Handler>();
  private readonly lanes: Record<Lane, Places>;
  private stopping = false;
  private poll: NodeJS.Timeout | null = null;
  private readonly active = new Set<Promise<void>>();
  /** What this process has taken and not finished. */
  private readonly runs = new Set<string>();

  constructor(private readonly db: Db, private readonly log: FastifyBaseLogger, concurrency: number) {
    this.lanes = { soon: { kinds: [], running: 0, places: SOON_AT_ONCE }, whenever: { kinds: [], running: 0, places: concurrency } };
  }

  on(kind: string, handler: Handler, lane: Lane = 'whenever'): this {
    this.handlers.set(kind, handler);
    this.lanes[lane].kinds.push(kind);
    return this;
  }

  /** Looks for work every few seconds, and at once after `kick()`. */
  start(everyMs = 3_000): void {
    const tick = async () => {
      if (this.stopping) return;
      await this.revive().catch((err: Error) => this.log.error({ err }, 'could not look for dead jobs'));
      this.kick();
      this.poll = setTimeout(() => void tick(), everyMs).unref();
    };
    void tick();
  }

  kick(): void {
    for (const lane of Object.values(this.lanes)) this.look(lane);
  }

  /** One runner goes looking. Finding something sends the next one, until every place is taken or nothing is left. */
  private look(lane: Places): void {
    if (this.stopping || !lane.kinds.length || lane.running >= lane.places) return;
    lane.running += 1;
    const work = this.one(lane.kinds, () => this.look(lane))
      .catch((err: Error) => (this.log.error({ err }, 'job runner failed'), false))
      .then((did) => {
        lane.running -= 1;
        this.active.delete(work);
        if (did) this.look(lane);
      });
    this.active.add(work);
  }

  /** Runs what is due until there is nothing left. For tests and one-off commands. */
  async drain(): Promise<number> {
    let n = 0;
    for (;;) {
      if (await this.one([...this.handlers.keys()])) n += 1;
      // Something another runner took before us may still be going, and may leave more behind.
      else if (this.active.size) await Promise.allSettled([...this.active]);
      else return n;
    }
  }

  /**
   * Gives what is running a moment to finish. Everyone on the site is waiting for the restart, so the rest goes
   * back in the row for the next process, as if it had never been tried.
   */
  async stop(maxMs = 3_000): Promise<void> {
    this.stopping = true;
    if (this.poll) clearTimeout(this.poll);
    await Promise.race([Promise.allSettled([...this.active]), new Promise((r) => setTimeout(r, maxMs).unref())]);
    const left = [...this.runs];
    this.runs.clear();
    if (left.length) await this.db.run(sql`update jobs set status = 'queued', run_id = null, attempt = attempt - 1, available_at = now(), updated_at = now()
      where status = 'running' and run_id = any(${left}::uuid[])`);
  }

  private async one(kinds: readonly string[], found: () => void = () => undefined): Promise<boolean> {
    const runId = randomUUID();
    const job = await this.db.one<Job>(sql`
      update jobs set status = 'running', run_id = ${runId}, attempt = attempt + 1, heartbeat_at = now(), updated_at = now()
       where id = (select id from jobs where status = 'queued' and available_at <= now() and kind = any(${kinds}::text[])
                   order by available_at limit 1 for update skip locked)
      returning id, kind, key, payload, attempt, max_attempts, run_id`);
    if (!job) return false;
    this.runs.add(runId);
    found();
    const mine = async () => (await this.db.one(sql`select 1 as ok from jobs where id = ${job.id} and run_id = ${runId} and status = 'running'`)) !== null;
    const beat = setInterval(() => {
      this.db.run(sql`update jobs set heartbeat_at = now() where id = ${job.id} and run_id = ${runId}`).catch(() => undefined);
    }, BEAT_MS);
    try {
      await this.handlers.get(job.kind)!(job, mine);
      await again(() => this.db.run(sql`update jobs set status = 'done', last_error = null, updated_at = now() where id = ${job.id} and run_id = ${runId}`));
      // It works again, so nothing of the same kind sits out the rest of a long wait.
      await this.db.run(sql`update jobs set available_at = now() where kind = ${job.kind} and status = 'queued' and available_at > now() and updated_at < now() - interval '1 minute'`);
    } catch (err) {
      // Handed on by a stop, or taken over by another process: then how this run ended means nothing.
      if (!this.runs.has(runId) || !(await mine().catch(() => true))) return true;
      const last = job.attempt >= job.max_attempts;
      this.log.error({ err, job: job.kind, attempt: job.attempt }, 'job failed');
      if (!isAway(err)) await recordError(this.db, `job ${job.kind}`, err).catch(() => undefined);
      await again(() => this.db.run(sql`update jobs set status = ${last ? 'failed' : 'queued'}, last_error = ${(err as Error).message.slice(0, 300)},
        available_at = now() + make_interval(secs => ${WAIT_SECONDS * 2 ** (job.attempt - 1)}), updated_at = now() where id = ${job.id} and run_id = ${runId}`));
    } finally {
      clearInterval(beat);
      this.runs.delete(runId);
    }
    return true;
  }

  /** Puts back work whose process died. */
  private async revive(): Promise<void> {
    await this.db.run(sql`update jobs set status = case when attempt >= max_attempts then 'failed' else 'queued' end, updated_at = now()
      where status = 'running' and heartbeat_at < now() - make_interval(secs => ${DEAD_SECONDS})`);
  }
}
