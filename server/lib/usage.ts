/**
 * What the paid services were used for, per person per day. Added up in memory
 * and written every few seconds, so counting never slows a reply.
 */

import type { FastifyBaseLogger } from 'fastify';
import { join, sql, type Db } from '../db/index.js';
import { indiaDate } from './time.js';

/** Tokens, letters and seconds. `live` is the quick model that talks with the student, `llm` are those that mark: they have different prices. */
export type Metric = 'live_in' | 'live_out' | 'llm_in' | 'llm_out' | 'tts_chars' | 'stt_seconds';
export interface Payer {
  userId: string;
  instituteId: string | null;
}

/**
 * Rupees for one unit: what Amazon asked in Sydney on 30 December 2026 for the
 * models and voices that the settings name when nobody changes them.
 */
const DOLLAR = 93;
export const RUPEES: Record<Metric, number> = {
  live_in: (0.1545 * DOLLAR) / 1e6,
  live_out: (0.618 * DOLLAR) / 1e6,
  llm_in: (0.1545 * DOLLAR) / 1e6,
  llm_out: (0.618 * DOLLAR) / 1e6,
  // Most of the time Aria speaks. The captain's voice costs nearly twice as much.
  tts_chars: (16 * DOLLAR) / 1e6,
  stt_seconds: (0.01 * DOLLAR) / 60,
};

/** No interview begins above the limit of the day. Those that are running may go this much over it, and then they stop as well. */
export const OVERRUN = 1.25;
export const SPENT = 'The spending limit for today is reached. It works again tomorrow.';

export class Usage {
  /** Rupees since midnight in India, whoever they were for. */
  private spent = { day: '', rupees: 0 };
  private pending = new Map<string, { day: string; payer: Payer; metric: Metric; amount: number }>();
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly db: Db, private readonly log: FastifyBaseLogger, private readonly everyMs = 15_000, private readonly dailyLimit = 0) {}

  add(payer: Payer | null | undefined, metric: Metric, amount: number): void {
    if (!(amount > 0)) return;
    const day = indiaDate();
    if (this.spent.day !== day) this.spent = { day, rupees: 0 };
    this.spent.rupees += amount * RUPEES[metric];
    if (!payer) return;
    const key = `${day}|${payer.userId}|${metric}`;
    const e = this.pending.get(key);
    if (e) e.amount += amount;
    else this.pending.set(key, { day, payer, metric, amount });
    this.timer ??= setTimeout(() => void this.flush(), this.everyMs).unref();
  }

  /** Whether today's services have cost more than `times` the limit in the settings. */
  over(times = 1): boolean {
    return this.dailyLimit > 0 && this.spent.day === indiaDate() && this.spent.rupees >= this.dailyLimit * times;
  }

  /** What was spent today before this process began. Without it a restart would forget the limit. */
  async recall(): Promise<void> {
    const day = indiaDate();
    const rows = await this.db.many<{ metric: Metric; amount: number }>(sql`select metric, sum(amount)::float8 as amount from usage_daily where day = ${day}::date group by metric`);
    const before = rows.reduce((n, r) => n + r.amount * (RUPEES[r.metric] ?? 0), 0);
    this.spent = { day, rupees: before + (this.spent.day === day ? this.spent.rupees : 0) };
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const rows = [...this.pending.values()];
    this.pending = new Map();
    if (!rows.length) return;
    try {
      // Joined to users, so an account deleted a moment ago is skipped.
      await this.db.run(sql`
        insert into usage_daily (day, user_id, institute_id, metric, amount)
        select v.day::date, u.id, v.institute::uuid, v.metric, v.amount::float8
          from (values ${join(rows.map((r) => sql`(${r.day}::text, ${r.payer.userId}::text, ${r.payer.instituteId}::text, ${r.metric}::text, ${String(r.amount)}::text)`))}) as v(day, who, institute, metric, amount)
          join users u on u.id = v.who::uuid
        on conflict (day, user_id, metric) do update set amount = usage_daily.amount + excluded.amount`);
    } catch (err) {
      this.log.error({ err }, 'usage could not be saved');
    }
  }
}
