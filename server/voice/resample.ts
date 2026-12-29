/**
 * 16 kHz to 24 kHz, a piece at a time. Amazon's voices come at the first, and
 * recordings, browsers and the line between them use the second. Drawing
 * straight lines between the samples would add a hiss above the voice, so this
 * is a proper filter: three samples for every one, smoothed, every second kept.
 */

const UP = 3;
const DOWN = 2;
/** Samples that each new one is made of. */
const REACH = 24;

/** The smoothing curve: everything above about 7.6 kHz goes. */
const CURVE = (() => {
  const n = REACH * UP;
  const h = new Float64Array(n);
  const middle = (n - 1) / 2;
  const cut = 7_600 / (16_000 * UP);
  for (let i = 0; i < n; i++) {
    const x = i - middle;
    const window = 0.42 + 0.5 * Math.cos((Math.PI * x) / (middle + 1)) + 0.08 * Math.cos((2 * Math.PI * x) / (middle + 1));
    h[i] = (Math.sin(2 * Math.PI * cut * x) / (Math.PI * x)) * window;
  }
  // Each of the three positions between two samples must keep the same loudness.
  for (let p = 0; p < UP; p++) {
    let sum = 0;
    for (let i = p; i < n; i += UP) sum += h[i]!;
    for (let i = p; i < n; i += UP) h[i]! /= sum;
  }
  return h;
})();

export class Faster {
  /** The last samples, which the next ones still need. */
  private past = new Float64Array(REACH - 1);
  /** Where the next sample falls, in thirds of an input sample from the first new one. */
  private at = 0;
  private odd: Buffer = Buffer.alloc(0);

  push(bytes: Uint8Array): Buffer {
    const all = Buffer.concat([this.odd, bytes]);
    const count = all.length >> 1;
    // Pieces can split a sample in half.
    this.odd = Buffer.from(all.subarray(count * 2));
    const x = new Float64Array(this.past.length + count);
    x.set(this.past);
    for (let i = 0; i < count; i++) x[this.past.length + i] = all.readInt16LE(i * 2);
    const out = Buffer.alloc(Math.max(0, Math.ceil((count * UP - this.at) / DOWN)) * 2);
    let o = 0;
    for (; this.at < count * UP; this.at += DOWN) {
      const newest = this.past.length + Math.floor(this.at / UP);
      let y = 0;
      for (let k = 0, i = this.at % UP; k < REACH; k++, i += UP) y += CURVE[i]! * x[newest - k]!;
      o = out.writeInt16LE(Math.max(-32_768, Math.min(32_767, Math.round(y))), o);
    }
    this.at -= count * UP;
    this.past = x.slice(count);
    return out;
  }
  /** What is still inside the filter. */
  end(): Buffer {
    return this.push(Buffer.alloc(REACH));
  }
}
