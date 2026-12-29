/** Speech to words for one written answer. Each stretch between pauses comes back as its own piece. */
import type { FromDictation } from '../../shared/voice';
import { Line, liveUrl, type Socket } from './line';

export interface DictationEvents {
  /** `done` when these are the final words of a stretch. Until then they may still change. */
  words(text: string, done: boolean): void;
  trouble(message: string): void;
}

export class Dictation {
  private readonly line: Line;
  private ready = false;
  /** What was said before the connection was up. */
  private waiting: Array<Uint8Array | { t: 'voice'; on: true } | { t: 'voice'; on: false; silence: number }> = [];
  private open = 0;
  private emptied: Array<() => void> = [];

  constructor(
    private readonly on: DictationEvents,
    /** The question being answered, so that its words are expected. */
    question?: string,
    url = liveUrl(`/voice/dictate${question ? `?question=${encodeURIComponent(question)}` : ''}`),
    make?: (url: string) => Socket,
  ) {
    this.line = new Line(url, { up: () => undefined, text: (raw) => this.told(JSON.parse(raw) as FromDictation), sound: () => undefined, down: (_code, failures) => this.down(failures) }, make);
    this.line.open();
  }

  start(): void {
    this.open += 1;
    this.send({ t: 'voice', on: true });
  }
  sound(packet: Uint8Array): void {
    if (this.ready) this.line.sendSound(packet);
    else if (this.waiting.length < 400) this.waiting.push(packet);
  }
  stop(silence: number): void {
    this.send({ t: 'voice', on: false, silence });
  }

  /** Resolves once every stretch has its final words, or after a few seconds without them. */
  settled(): Promise<void> {
    if (!this.open) return Promise.resolve();
    return new Promise((resolve) => {
      const limit = setTimeout(resolve, 5_000);
      this.emptied.push(() => {
        clearTimeout(limit);
        resolve();
      });
    });
  }
  close(): void {
    this.line.close();
    this.finish();
  }

  private finish(): void {
    this.open = 0;
    for (const f of this.emptied.splice(0)) f();
  }
  private send(m: { t: 'voice'; on: true } | { t: 'voice'; on: false; silence: number }): void {
    if (this.ready) this.line.send(m);
    else this.waiting.push(m);
  }

  private told(m: FromDictation): void {
    if (m.t === 'ready') {
      this.ready = true;
      this.line.settled();
      for (const w of this.waiting.splice(0)) {
        if (w instanceof Uint8Array) this.line.sendSound(w);
        else this.line.send(w);
      }
    } else if (m.t === 'words') {
      this.on.words(m.text, m.done);
      if (!m.done) return;
      this.open = Math.max(0, this.open - 1);
      if (!this.open) this.finish();
    } else if (m.t === 'trouble') this.on.trouble(m.message);
  }

  private down(failures: number): boolean {
    const lost = this.ready && this.open > 0;
    this.ready = false;
    if (lost) {
      this.on.trouble('The connection dropped, so the last words were not heard. Say them again.');
      this.finish();
    }
    if (failures < 3) return true;
    this.waiting = [];
    this.on.trouble('Speaking is not available right now. Type your answer instead.');
    this.finish();
    return false;
  }
}
