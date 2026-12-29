/**
 * Saves the answers of a test while it is being taken. One request at a time,
 * the newest answers always win, and what could not be sent stays in this
 * browser until it can be.
 */
import { packAnswers, readAnswers } from '../../../shared/cet/engine';

export type Saving = 'saved' | 'saving' | 'waiting' | 'elsewhere' | 'over';
type Answers = ReadonlyArray<number | null>;

export interface KeeperOptions {
  rev: number;
  send: (rev: number, answers: string) => Promise<{ over: boolean }>;
  /** Told when a second window has saved something newer. Only that is not tried again. */
  isElsewhere: (err: unknown) => boolean;
  on: (s: Saving) => void;
  store?: Pick<Storage, 'setItem' | 'removeItem'>;
  key: string;
  /** Milliseconds after the last change, and before trying again. */
  after?: number;
  again?: number;
}

export class Keeper {
  private rev: number;
  private next: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private stopped = false;
  constructor(private readonly o: KeeperOptions) {
    this.rev = o.rev;
  }

  change(answers: Answers): void {
    if (this.stopped) return;
    this.next = packAnswers(answers);
    this.keep(this.next);
    this.o.on('saving');
    this.soon(this.o.after ?? 900);
  }

  /** Sends what is waiting now. Resolves when it has arrived or could not be sent. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    await this.running;
    if (this.next !== null && !this.stopped) await (this.running = this.go().finally(() => (this.running = null)));
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private soon(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async go(): Promise<void> {
    const sent = this.next!;
    // A new number even when only the reply got lost: the answers may have changed since.
    this.rev += 1;
    try {
      const { over } = await this.o.send(this.rev, sent);
      if (over) {
        this.stop();
        this.forget();
        return this.o.on('over');
      }
      if (this.next === sent) {
        this.next = null;
        this.forget();
        this.o.on('saved');
      } else this.soon(0);
    } catch (err) {
      if (this.stopped) return;
      if (this.o.isElsewhere(err)) {
        this.stop();
        this.forget();
        return this.o.on('elsewhere');
      }
      this.o.on('waiting');
      this.soon(this.o.again ?? 4_000);
    }
  }

  private keep(answers: string): void {
    try {
      this.o.store?.setItem(this.o.key, answers);
    } catch {
      // Full, or not allowed. The answers still go to the server.
    }
  }
  private forget(): void {
    try {
      this.o.store?.removeItem(this.o.key);
    } catch {
      // As above.
    }
  }
}

/** What this browser kept because it could not be sent, when it fits this test. */
export function keptAnswers(store: Pick<Storage, 'getItem'> | undefined, key: string, size: number): Array<number | null> | null {
  try {
    const s = store?.getItem(key);
    return s && /^[0-3-]+$/.test(s) && s.length === size ? readAnswers(s) : null;
  } catch {
    return null;
  }
}

/** 9000 seconds as 2:30:00, and less than an hour as 24:05. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:${two(Math.floor((s % 3600) / 60))}` : Math.floor(s / 60)}:${two(s % 60)}`;
}
