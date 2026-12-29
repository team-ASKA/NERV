/**
 * One queue per provider, shared by every student. Limits belong to our
 * account, not to a student, so a class starting together can use them up. A
 * request that does not fit waits briefly for the next slice of the minute
 * instead of being sent to a certain refusal.
 */

import type { Provider } from '../config.js';

const SLICE_MS = 5_000;

export class Gate {
  private readonly used = new Map<string, number>();
  constructor(private readonly rpm: Record<Provider, number>, private readonly now: () => number = Date.now) {}

  /** False when the wait would be longer than `maxWaitMs`. */
  async enter(p: Provider, maxWaitMs = 6_000): Promise<boolean> {
    const rpm = this.rpm[p];
    if (!rpm) return true;
    const perSlice = Math.max(1, Math.floor((rpm * SLICE_MS) / 60_000));
    const until = this.now() + maxWaitMs;
    for (;;) {
      const slice = Math.floor(this.now() / SLICE_MS);
      const key = `${p}:${slice}`;
      const n = (this.used.get(key) ?? 0) + 1;
      if (n <= perSlice) {
        if (this.used.size > 50) for (const k of this.used.keys()) if (Number(k.split(':')[1]) < slice) this.used.delete(k);
        this.used.set(key, n);
        return true;
      }
      const wait = (slice + 1) * SLICE_MS - this.now() + Math.random() * 250;
      if (this.now() + wait > until) return false;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
