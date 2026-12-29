/**
 * A WebSocket that looks after itself: it comes back after a drop, and notices
 * a connection that has died without saying so, as mobile networks like to do.
 */

export interface LineEvents {
  up(): void;
  text(raw: string): void;
  sound(message: Uint8Array): void;
  /** It closed. Answer whether to try again. `failures` counts tries in a row that never connected. */
  down(code: number, failures: number): boolean;
}

export interface Socket {
  binaryType: string;
  readyState: number;
  onopen: ((e: never) => unknown) | null;
  onmessage: ((e: never) => unknown) | null;
  onclose: ((e: never) => unknown) | null;
  onerror: ((e: never) => unknown) | null;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(code?: number): void;
}

const WAITS = [300, 800, 1_500, 3_000, 5_000];
/** A phone between two networks can leave an attempt to connect hanging. */
const OPENING = [4_000, 6_000, 9_000, 12_000];
const PING_MS = 3_000;
/** Without a sign of life for this long, a connection counts as dead. Longer each time on a slow network. */
const DEAD_MS = 5_000;
const DEAD_MOST_MS = 20_000;
/** When there is reason to think the connection is gone. */
const DOUBT_MS = 2_000;
const OPEN = 1;

/** Only some browsers tell when a phone goes from one network to another. */
const network = (): EventTarget | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { connection?: EventTarget }).connection);

export const liveUrl = (path: string): string => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/v1${path}`;

export class Line {
  private ws: Socket | null = null;
  private tries = 0;
  private failures = 0;
  private closed = false;
  private again: ReturnType<typeof setTimeout> | null = null;
  private pulse: ReturnType<typeof setInterval> | null = null;
  private dead: ReturnType<typeof setTimeout> | null = null;
  private deadMs = DEAD_MS;
  private readonly hurry = () => {
    if (!this.again) return;
    clearTimeout(this.again);
    this.open();
  };
  /** The network changed, or the page was asleep: find out at once whether the connection still works. */
  private readonly doubt = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.again) return this.hurry();
    if (this.dead) clearTimeout(this.dead);
    this.dead = null;
    if (this.ws?.readyState === OPEN) this.ping(DOUBT_MS);
  };

  constructor(
    private readonly url: string,
    private readonly on: LineEvents,
    private readonly make: (url: string) => Socket = (u) => new WebSocket(u) as unknown as Socket,
  ) {}

  open(): void {
    this.again = null;
    this.closed = false;
    this.watch(true);
    const ws = this.make(this.url);
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    let opened = false;
    const slow = setTimeout(() => {
      this.failures += 1;
      this.lost(ws, 1006);
    }, OPENING[Math.min(this.failures, OPENING.length - 1)]);
    ws.onopen = () => {
      if (this.ws !== ws) return;
      clearTimeout(slow);
      opened = true;
      this.failures = 0;
      this.pulse = setInterval(() => this.ping(), PING_MS);
      this.on.up();
    };
    ws.onmessage = (e: { data: string | ArrayBuffer }) => {
      if (this.ws !== ws) return;
      if (this.dead) clearTimeout(this.dead);
      this.dead = null;
      this.deadMs = Math.max(DEAD_MS, this.deadMs * 0.99);
      if (typeof e.data === 'string') this.on.text(e.data);
      else this.on.sound(new Uint8Array(e.data));
    };
    ws.onerror = () => undefined;
    ws.onclose = (e: { code: number }) => {
      clearTimeout(slow);
      if (!opened && this.ws === ws) this.failures += 1;
      this.lost(ws, e.code);
    };
  }

  /** Everything is going well: the next drop starts from the shortest wait again. */
  settled(): void {
    this.tries = 0;
  }

  send(message: object): boolean {
    if (this.ws?.readyState !== OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }
  sendSound(packet: Uint8Array): boolean {
    if (this.ws?.readyState !== OPEN) return false;
    this.ws.send(packet as Uint8Array<ArrayBuffer>);
    return true;
  }

  /** Drop this connection and make a new one. */
  restart(): void {
    if (this.ws) this.lost(this.ws, 1006);
  }

  close(): void {
    this.closed = true;
    this.quiet();
    if (this.again) clearTimeout(this.again);
    this.again = null;
    this.watch(false);
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000);
  }

  private ping(limit = this.deadMs): void {
    this.send({ t: 'ping' });
    this.dead ??= setTimeout(() => {
      this.dead = null;
      this.deadMs = Math.min(DEAD_MOST_MS, this.deadMs * 1.5);
      if (this.ws) this.lost(this.ws, 1006);
    }, limit);
  }

  private watch(on: boolean): void {
    if (typeof window === 'undefined') return;
    const set = (to: EventTarget | undefined, name: string, fn: () => void) => (on ? to?.addEventListener(name, fn) : to?.removeEventListener(name, fn));
    set(window, 'online', this.doubt);
    set(document, 'visibilitychange', this.doubt);
    set(network(), 'change', this.doubt);
  }

  private quiet(): void {
    if (this.pulse) clearInterval(this.pulse);
    if (this.dead) clearTimeout(this.dead);
    this.pulse = null;
    this.dead = null;
  }

  private lost(ws: Socket, code: number): void {
    if (this.ws !== ws) return;
    this.ws = null;
    this.quiet();
    ws.close();
    if (this.closed || !this.on.down(code, this.failures)) return;
    const wait = WAITS[Math.min(this.tries++, WAITS.length - 1)]!;
    // Spread out, so a whole class does not come back in the same instant.
    this.again = setTimeout(() => this.open(), wait * (0.8 + Math.random() * 0.4));
  }
}
