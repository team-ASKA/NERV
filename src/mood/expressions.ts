/**
 * Reads the student's expression in a browser: a small picture of their video a
 * few times a second, and only while they speak. Everything happens on their
 * device. On a slow phone it looks less often, so that it never takes more than
 * a quarter of one processor core, and where it cannot run the interviewer goes
 * by the voice and the words alone.
 */

import type { FromExpressions, ToExpressions } from './expression.worker';

const EVERY = 350;
/** The longer side of the picture. The face is most of it, and the reader works on a square of 256. */
const SIDE = 480;
/** Four megabytes on a slow line. Until then there is simply no reading of the face. */
const LOADING = 120_000;
/** No answer for this long: it does not work here. */
const DEAD = 15_000;

export class Expressions {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  private timer: ReturnType<typeof setTimeout> | undefined;
  private wanted = false;
  private busy = false;
  private began = 0;
  private closed = false;

  private constructor(private readonly worker: Worker, private readonly video: () => HTMLVideoElement | null, private readonly on: { look(parts: number[]): void; failed(): void }) {
    worker.onmessage = (e: MessageEvent<FromExpressions>) => {
      if (e.data.t === 'seen') this.seen(e.data);
      else if (e.data.t === 'failed') this.fail();
    };
    worker.onerror = () => this.fail();
  }

  /** `video` gives the element that shows the student, or null while there is none. */
  static async open(video: () => HTMLVideoElement | null, on: { look(parts: number[]): void; failed(): void }): Promise<Expressions> {
    if (typeof OffscreenCanvas === 'undefined') throw new Error('This browser cannot read faces.');
    const worker = new Worker(new URL('./expression.worker.ts', import.meta.url), { type: 'module' });
    try {
      await new Promise<void>((resolve, reject) => {
        const limit = setTimeout(() => reject(new Error('The face reader did not start.')), LOADING);
        const settle = (then: () => void) => {
          clearTimeout(limit);
          then();
        };
        worker.onmessage = (e: MessageEvent<FromExpressions>) => settle(() => (e.data.t === 'ready' ? resolve() : reject(new Error(e.data.t === 'failed' ? e.data.why : 'The face reader did not start.'))));
        worker.onerror = (e) => settle(() => reject(new Error(e.message || 'The face reader did not start.')));
        worker.postMessage({ t: 'open' } satisfies ToExpressions);
      });
      return new Expressions(worker, video, on);
    } catch (err) {
      worker.terminate();
      throw err;
    }
  }

  /** They are speaking, so their face says something. */
  want(on: boolean): void {
    if (this.wanted === on || this.closed) return;
    this.wanted = on;
    if (on && !this.busy) this.after(Math.max(0, EVERY - (performance.now() - this.began)));
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.worker.terminate();
  }

  private after(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.take(), ms);
  }

  private fail(): void {
    if (this.closed) return;
    this.close();
    this.on.failed();
  }

  private take(): void {
    if (!this.wanted || this.busy) return;
    const v = this.video();
    if (!this.ctx) return this.fail();
    if (!v || document.hidden || v.readyState < 2 || !v.videoWidth) return this.after(EVERY);
    const k = Math.min(1, SIDE / Math.max(v.videoWidth, v.videoHeight));
    const width = Math.max(1, Math.round(v.videoWidth * k));
    const height = Math.max(1, Math.round(v.videoHeight * k));
    if (this.canvas.width !== width || this.canvas.height !== height) Object.assign(this.canvas, { width, height });
    this.began = performance.now();
    try {
      this.ctx.drawImage(v, 0, 0, width, height);
      const picture = this.ctx.getImageData(0, 0, width, height);
      this.worker.postMessage({ t: 'look', picture } satisfies ToExpressions, [picture.data.buffer]);
    } catch {
      return this.fail();
    }
    this.busy = true;
    this.timer = setTimeout(() => this.fail(), DEAD);
  }

  private seen(m: Extract<FromExpressions, { t: 'seen' }>): void {
    if (this.closed) return;
    this.busy = false;
    this.after(Math.max(0, Math.max(EVERY, m.took * 4) - (performance.now() - this.began)));
    if (m.parts) this.on.look(m.parts);
  }
}
