/**
 * Request limits, counted in this process. The platform runs as one web
 * process, so one count is the whole count; limits that must survive a restart
 * (interviews a day, failed sign-ins) live in the database instead.
 */

import { tooMany } from '../errors.js';

export interface Window {
  max: number;
  /** Seconds. */
  per: number;
}

const HOUR = 3_600;
const DAY = 86_400;

/** One household, phone or school. Each of those gets 2^64 addresses of IPv6 to itself, so there the network counts, not the address. */
export function addressKey(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [left = '', right] = ip.toLowerCase().replace(/%.*$/, '').split('::');
  const start = left ? left.split(':') : [];
  const end = right ? right.split(':') : [];
  const all = right === undefined ? start : [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return `${all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Far above what a person does. Anything near these numbers is a loop. */
export const LIMITS = {
  read: [{ max: 240, per: 60 }],
  write: [{ max: 60, per: 60 }],
  staffRead: [{ max: 300, per: 60 }],
  staffWrite: [{ max: 90, per: 60 }],
  /** Makes or replaces many people at once. */
  bulk: [{ max: 12, per: 60 }, { max: 120, per: HOUR }],
  /** Before anyone is signed in this counts an address, which a whole institute can share: three hundred people joining together make about 1,500. */
  door: [{ max: 3_000, per: 300 }],
  me: [{ max: 1_500, per: 300 }],
  /** One email or phone number. */
  signIn: [{ max: 12, per: 60 }, { max: 60, per: HOUR }],
  /** Wrong passwords from one address, whoever they were for. */
  wrongSignIn: [{ max: 60, per: 300 }, { max: 200, per: HOUR }],
  password: [{ max: 6, per: 60 }, { max: 30, per: HOUR }],
  device: [{ max: 40, per: 60 }, { max: 600, per: DAY }],
  interviewStart: [{ max: 10, per: 60 }, { max: 60, per: HOUR }],
  voice: [{ max: 12, per: 60 }, { max: 120, per: HOUR }],
  speech: [{ max: 90, per: 60 }, { max: 1_500, per: HOUR }, { max: 3_000, per: DAY }],
  practice: [{ max: 12, per: 60 }, { max: 120, per: DAY }],
  /** Each is two short requests to the model. */
  coach: [{ max: 12, per: 60 }, { max: 100, per: DAY }],
  testStart: [{ max: 12, per: 60 }, { max: 200, per: DAY }],
  /** Each answer of a practice, and each save of a test. */
  testAnswer: [{ max: 90, per: 60 }, { max: 6_000, per: DAY }],
  lesson: [{ max: 30, per: 60 }, { max: 400, per: DAY }],
  heavyModel: [{ max: 5, per: 60 }, { max: 40, per: HOUR }],
  export: [{ max: 4, per: 60 }, { max: 20, per: DAY }],
} as const satisfies Record<string, readonly Window[]>;

export type LimitName = keyof typeof LIMITS;

export class Limiter {
  private readonly seen = new Map<string, { count: number; resets: number }>();
  private swept = 0;
  constructor(private readonly now: () => number = Date.now) {}

  /** Seconds to wait, or 0 when allowed. Counts the attempt either way. */
  hit(key: string, windows: readonly Window[]): number {
    const now = this.now();
    // Not on every request: that would be work an attacker could make us do.
    if (this.seen.size > 20_000 && now - this.swept >= 1_000) this.sweep(now);
    let wait = 0;
    for (const w of windows) {
      const id = `${key}|${w.per}`;
      let e = this.seen.get(id);
      if (!e || e.resets <= now) this.seen.set(id, (e = { count: 0, resets: now + w.per * 1000 }));
      e.count += 1;
      if (e.count > w.max) wait = Math.max(wait, Math.ceil((e.resets - now) / 1000));
    }
    return wait;
  }

  /** Seconds to wait once the limit is reached, or 0. Counts nothing. */
  wait(key: string, windows: readonly Window[]): number {
    const now = this.now();
    return windows.reduce((wait, w) => {
      const e = this.seen.get(`${key}|${w.per}`);
      return e && e.resets > now && e.count >= w.max ? Math.max(wait, Math.ceil((e.resets - now) / 1000)) : wait;
    }, 0);
  }

  /** The same, refusing with a proper answer. */
  enforce(key: string, windows: readonly Window[], message?: string): void {
    const wait = this.hit(key, windows);
    if (wait) throw tooMany(wait, message);
  }

  forget(key: string): void {
    for (const id of this.seen.keys()) if (id.startsWith(`${key}|`)) this.seen.delete(id);
  }

  clear(): void {
    this.seen.clear();
  }

  private sweep(now: number): void {
    this.swept = now;
    for (const [k, v] of this.seen) if (v.resets <= now) this.seen.delete(k);
  }
}
