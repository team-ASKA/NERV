/**
 * The camera check in a browser: takes a small picture of the student's video
 * about twice a second and has it looked at. On a slow phone it looks less
 * often, so that it never takes more than a quarter of one processor core.
 */

import type { FromFinder, ToFinder } from './face.worker';
import type { Look } from './watcher';
import weightsUrl from './yunet.f16.bin?url';
import { STEP } from './yunet';

const EVERY = 500;
/** The longer side of the picture. A face three metres away is still found in it. */
const SIDE = 256;
/** No answer for this long: the check does not work here. */
const DEAD = 15_000;

export class Sight {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  private timer: ReturnType<typeof setTimeout> | undefined;
  private began = 0;
  private print: number | null = null;
  private closed = false;

  private constructor(private readonly worker: Worker, private readonly video: () => HTMLVideoElement | null, private readonly on: { look(l: Look): void; failed(): void }) {
    worker.onmessage = (e: MessageEvent<FromFinder>) => {
      if (e.data.t === 'seen') this.seen(e.data);
    };
    worker.onerror = () => this.fail();
    this.after(0);
  }

  /** `video` gives the element that shows the student, or null while there is none. */
  static async open(video: () => HTMLVideoElement | null, on: { look(l: Look): void; failed(): void }): Promise<Sight> {
    const res = await fetch(weightsUrl);
    if (!res.ok) throw new Error(`face finder: ${res.status}`);
    const weights = await res.arrayBuffer();
    const worker = new Worker(new URL('./face.worker.ts', import.meta.url), { type: 'module' });
    try {
      await new Promise<void>((resolve, reject) => {
        const limit = setTimeout(() => reject(new Error('The face finder did not start.')), DEAD);
        worker.onmessage = () => {
          clearTimeout(limit);
          resolve();
        };
        worker.onerror = (e) => reject(new Error(e.message || 'The face finder did not start.'));
        worker.postMessage({ t: 'open', weights } satisfies ToFinder, [weights]);
      });
      return new Sight(worker, video, on);
    } catch (err) {
      worker.terminate();
      throw err;
    }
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
    const v = this.video();
    if (!this.ctx) return this.fail();
    // A page out of sight has no picture either.
    if (!v || document.hidden || v.readyState < 2 || !v.videoWidth) return this.after(EVERY);
    const k = SIDE / Math.max(v.videoWidth, v.videoHeight);
    const width = Math.max(1, Math.round((v.videoWidth * k) / STEP)) * STEP;
    const height = Math.max(1, Math.round((v.videoHeight * k) / STEP)) * STEP;
    if (this.canvas.width !== width || this.canvas.height !== height) Object.assign(this.canvas, { width, height });
    this.began = Date.now();
    try {
      this.ctx.drawImage(v, 0, 0, width, height);
      const pixels = this.ctx.getImageData(0, 0, width, height).data.buffer as ArrayBuffer;
      this.worker.postMessage({ t: 'look', pixels, width, height } satisfies ToFinder, [pixels]);
    } catch {
      return this.fail();
    }
    this.timer = setTimeout(() => this.fail(), DEAD);
  }

  private seen(m: Extract<FromFinder, { t: 'seen' }>): void {
    if (this.closed) return;
    const same = m.print === this.print;
    this.print = m.print;
    this.after(Math.max(0, Math.max(EVERY, m.took * 4) - (Date.now() - this.began)));
    this.on.look({ at: this.began, faces: m.faces, dark: m.dark, same });
  }
}
