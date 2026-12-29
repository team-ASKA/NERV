/**
 * Leaves something alone for a while once it is clear that it does not answer.
 * Without this, every sentence would wait for the same service to fail again.
 */
export class Breaker {
  private misses = 0;
  private until = 0;
  constructor(private readonly o: { after: number; restMs: number }, private readonly now: () => number = Date.now) {}

  get resting(): boolean {
    return this.now() < this.until;
  }
  worked(): void {
    this.misses = 0;
  }
  /** It failed. True when that was once too often, and it is now left alone. */
  missed(): boolean {
    this.misses += 1;
    if (this.misses < this.o.after || this.resting) return false;
    this.rest(this.o.restMs);
    return true;
  }
  rest(ms: number): void {
    this.misses = 0;
    this.until = Math.max(this.until, this.now() + ms);
  }
  wake(): void {
    this.misses = 0;
    this.until = 0;
  }
}
