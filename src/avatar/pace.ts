/** Decides whether a device keeps up with drawing the faces. The voice and the interview come first. */

/** Pictures a second. Below this it looks broken, and the rest of the page suffers. */
const ENOUGH = 18;
/** How long it must be too slow before anything changes. */
const WINDOW_MS = 3_000;
/** The page was hidden, or the computer slept. That says nothing. */
const ASLEEP_MS = 700;

export class Pace {
  rate = 0;
  private time = 0;
  private drawn = 0;
  private reduced = false;

  /** Something new was added: judge again from here. */
  reset(): void {
    this.time = 0;
    this.drawn = 0;
  }

  /** The gap since the last picture, in milliseconds. */
  tick(gap: number): 'fine' | 'less' | 'stop' {
    if (gap > ASLEEP_MS) {
      this.reset();
      return 'fine';
    }
    this.time += gap;
    this.drawn++;
    if (this.time < WINDOW_MS) return 'fine';
    this.rate = (this.drawn * 1000) / this.time;
    this.reset();
    if (this.rate >= ENOUGH) return 'fine';
    // First with fewer dots. If that does not help, not at all.
    if (this.reduced) return 'stop';
    this.reduced = true;
    return 'less';
  }
}
