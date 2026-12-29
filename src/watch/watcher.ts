/**
 * The fair play check as a machine without a browser: looks at the camera
 * picture and events of the page go in, notices come out.
 *
 * A glance is not a notice. Each kind has to last a while before it counts, and
 * has to be over for a moment before it is over. Where someone usually looks is
 * learned from them, because one phone lies on a table and another stands on a
 * shelf. What cannot be judged, such as a dark picture, is never held against
 * them as something they did.
 */

import type { NoticeKind } from '../../shared/watch';
import type { Face } from './yunet';

/** One look at the camera picture. */
export interface Look {
  /** When, as `Date.now()`. The other clock may stand still while a phone sleeps. */
  at: number;
  faces: Face[];
  /** So dark that a face would not show. */
  dark: boolean;
  /** Not one pixel is different from the look before. A real camera never does that. */
  same: boolean;
}

export type Kind = Exclude<NoticeKind, 'away'>;
export interface WatchNotice {
  id: string;
  kind: Kind;
  from: number;
  /** Null while it goes on. */
  lasted: number | null;
}

export interface WatchView {
  /** What the camera check sees at this moment. Null before it has seen anything. */
  sees: 'you' | 'nobody' | 'several' | 'dark' | 'still' | null;
  /** The notice that is going on now. */
  now: Kind | null;
}

type Lasting = 'window' | 'company' | 'absent' | 'aside' | 'blind';
/** How long something has to last before it is a notice, in milliseconds. */
export const AFTER: Record<Lasting, number> = { window: 3_000, company: 2_000, absent: 4_000, aside: 5_000, blind: 4_000 };
const OVER = 1_500;
/** What the student is told first, when two things go on at once. */
const TELL_FIRST: Kind[] = ['company', 'blind', 'absent', 'window', 'aside'];

/** How sure the network has to be of a face: a new one, one that was there a moment ago, and another person. */
const SURE = { new: 0.6, known: 0.45, other: 0.7 };
/** Somebody further away than about three times the student's distance is not sitting an interview with them. */
const OTHER_WIDTH = 0.35;
/** A face that never moves by this much of its own width is on a poster. */
const MOVES = 0.08;
/** Turned further than this from where they usually look. The edge of a laptop's screen is at about 15 degrees. */
const ASIDE = { degrees: 28, down: 0.1 };
/** Where they usually look: this many looks, kept a few seconds apart once there are some. */
const USUAL = { least: 5, quick: 10, most: 40, apart: 3_000 };
/** Between two looks. After a longer gap nobody knows what happened in it. */
const GAP = 3_000;
/** More than this in one round says nothing new. */
const MOST = 60;

const middle = (f: Face) => ({ x: f.x + f.w / 2, y: f.y + f.h / 2 });
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]!;

/**
 * Where a face is turned: to the side in degrees, and down as the place of the
 * nose between the eyes (0) and the mouth (1). Measured along the face itself,
 * so a tilted head or phone does not matter.
 */
export function turned(f: Face): { side: number; down: number } {
  const [rx, ry, lx, ly, nx, ny, ax, ay, bx, by] = f.points as [number, number, number, number, number, number, number, number, number, number];
  const ex = (rx + lx) / 2;
  const ey = (ry + ly) / 2;
  const long = Math.hypot((ax + bx) / 2 - ex, (ay + by) / 2 - ey) || 1;
  const ux = ((ax + bx) / 2 - ex) / long;
  const uy = ((ay + by) / 2 - ey) / long;
  const across = (nx - ex) * uy - (ny - ey) * ux;
  const eyes = Math.abs((lx - rx) * uy - (ly - ry) * ux);
  return {
    side: (Math.atan((1.65 * across) / Math.max(eyes, 0.01 * long)) * 180) / Math.PI,
    down: ((nx - ex) * ux + (ny - ey) * uy) / long,
  };
}

interface Steady {
  going: boolean;
  from: number;
  last: number;
  id: string | null;
}
const calm = (): Steady => ({ going: false, from: 0, last: 0, id: null });

export class Watcher {
  view: WatchView = { sees: null, now: null };
  /** They type their answers, so they look at the keys. */
  typing = false;
  /** Null until a round runs. Before that it only learns how they sit. */
  private tell: ((n: WatchNotice) => void) | null = null;
  /** The notices of this round, so that none is ended that was never told. */
  private readonly said = new Set<string>();
  private readonly steady: Record<Lasting, Steady> = { window: calm(), company: calm(), absent: calm(), aside: calm(), blind: calm() };
  private left: { id: string; from: number } | null = null;
  private front = true;
  private cameraOn = false;
  private cameraWorks = true;
  private own: Face | null = null;
  private other: { x: number; y: number; w: number; from: number; last: number; moved: boolean } | null = null;
  private usual: Array<{ side: number; down: number }> = [];
  private keptAt = -Infinity;
  private lookedAt = -Infinity;
  private seeing: WatchView['sees'] = null;
  private time = { watched: 0, seen: 0, faced: 0 };

  /** `camera` when this interview also watches the picture. `changed` is called when the view did. */
  constructor(private readonly camera: boolean, private readonly changed: () => void = () => undefined) {}

  begin(at: number, tell: (n: WatchNotice) => void): void {
    this.tell = tell;
    this.said.clear();
    this.time = { watched: 0, seen: 0, faced: 0 };
    // What was going on before the round is not part of it.
    for (const s of Object.values(this.steady)) Object.assign(s, { from: at, last: s.going ? at : s.last, id: null });
    if (this.other) this.other.from = at;
  }

  end(at: number): void {
    this.shown(at);
    for (const kind of Object.keys(this.steady) as Lasting[]) this.over(kind);
    this.tell = null;
  }

  /** The page went out of sight: another tab, another app, or the screen was locked. */
  hidden(at: number): void {
    if (this.left) return;
    // Nobody knows what the camera would have seen from here on.
    for (const kind of Object.keys(this.steady) as Lasting[]) this.over(kind);
    this.other = null;
    this.left = { id: crypto.randomUUID(), from: at };
    this.say({ ...this.left, kind: 'left', lasted: null });
  }

  shown(at: number): void {
    if (!this.left) return;
    this.say({ ...this.left, kind: 'left', lasted: at - this.left.from });
    this.left = null;
  }

  /** Whether this window has the keyboard. */
  focused(on: boolean): void {
    this.front = on;
  }

  pasted(at: number): void {
    this.say({ id: crypto.randomUUID(), kind: 'pasted', from: at, lasted: 0 });
  }

  /** `works` is false when the check cannot run here. Then it says nothing about the picture. */
  power(on: boolean, works = true): void {
    this.cameraOn = on;
    this.cameraWorks = works;
    if (on && works) return;
    this.own = this.other = null;
    this.show(null);
  }

  /** Twice a second, for what is there without a picture. */
  tick(at: number): void {
    if (this.left) return;
    this.step('window', at, !this.front);
    if (!this.camera || !this.cameraWorks || this.cameraOn) return;
    for (const kind of ['company', 'absent', 'aside'] as const) this.over(kind);
    this.step('blind', at, true);
  }

  look(l: Look): void {
    if (this.left || !this.camera || !this.cameraOn) return;
    const { at } = l;
    const passed = at - this.lookedAt;
    this.lookedAt = at;
    const own = this.pick(l.faces);
    const seen = own !== null && !l.same;
    this.step('blind', at, l.same || (!own && l.dark));
    this.step('absent', at, !own && !l.dark && !l.same);
    const several = this.someoneElse(at, own, l.faces);
    this.step('company', at, several && this.other!.moved, this.other?.from);
    const facing = seen && this.facing(at, own);
    this.step('aside', at, seen && !facing);
    if (this.tell && passed < GAP) {
      this.time.watched += passed;
      if (seen) this.time.seen += passed;
      if (facing) this.time.faced += passed;
    }
    this.show(l.same ? 'still' : several ? 'several' : own ? 'you' : l.dark ? 'dark' : 'nobody');
  }

  /** Milliseconds since this was last asked. */
  spent(): { watched: number; seen: number; faced: number } {
    const t = this.time;
    this.time = { watched: 0, seen: 0, faced: 0 };
    return { watched: Math.round(t.watched), seen: Math.round(t.seen), faced: Math.round(t.faced) };
  }

  // -----------------------------------------------------------------------------

  /** The student: the largest face, and one that was there a moment ago is believed more easily. */
  private pick(faces: Face[]): Face | null {
    const was = this.own;
    const known = (f: Face) => {
      if (!was) return false;
      const a = middle(f);
      const b = middle(was);
      return Math.abs(a.x - b.x) < was.w * 0.6 && Math.abs(a.y - b.y) < was.h * 0.6 && f.w > was.w * 0.6 && f.w < was.w * 1.6;
    };
    const own = faces.filter((f) => f.score >= SURE.new || (f.score >= SURE.known && known(f))).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
    if (own) this.own = own;
    return own;
  }

  private someoneElse(at: number, own: Face | null, faces: Face[]): boolean {
    const f = own && faces.filter((x) => x !== own && x.score >= SURE.other && x.w >= own.w * OTHER_WIDTH).sort((a, b) => b.w - a.w)[0];
    const o = this.other;
    if (!f) {
      if (o && at - o.last >= OVER) this.other = null;
      return false;
    }
    const { x, y } = middle(f);
    if (!o) this.other = { x, y, w: f.w, from: at, last: at, moved: false };
    else {
      o.last = at;
      o.moved ||= Math.max(Math.abs(x - o.x), Math.abs(y - o.y), Math.abs(f.w - o.w)) > MOVES * o.w;
    }
    return true;
  }

  private facing(at: number, f: Face): boolean {
    if (this.typing) return true;
    const t = turned(f);
    const { usual } = this;
    const away = usual.length >= USUAL.least
      && (Math.abs(t.side - median(usual.map((u) => u.side))) > ASIDE.degrees || t.down - median(usual.map((u) => u.down)) > ASIDE.down);
    if (away) return false;
    if (usual.length < USUAL.quick || at - this.keptAt >= USUAL.apart) {
      this.keptAt = at;
      usual.push(t);
      if (usual.length > USUAL.most) usual.shift();
    }
    return true;
  }

  private step(kind: Lasting, at: number, on: boolean, from = at): void {
    const s = this.steady[kind];
    if (!on) {
      if (s.going && at - s.last >= OVER) this.over(kind);
      return;
    }
    if (!s.going) Object.assign(s, { going: true, from });
    s.last = at;
    if (!s.id && this.tell && at - s.from >= AFTER[kind]) {
      s.id = crypto.randomUUID();
      this.say({ id: s.id, kind, from: s.from, lasted: null });
      this.told();
    }
  }

  private over(kind: Lasting): void {
    const s = this.steady[kind];
    const { id } = s;
    s.going = false;
    s.id = null;
    if (!id) return;
    this.say({ id, kind, from: s.from, lasted: s.last - s.from });
    this.told();
  }

  private say(n: WatchNotice): void {
    if (!this.tell || (!this.said.has(n.id) && this.said.size >= MOST)) return;
    this.said.add(n.id);
    this.tell(n);
  }

  private told(): void {
    const now = TELL_FIRST.find((k) => this.steady[k as Lasting].id) ?? null;
    if (now === this.view.now) return;
    this.view = { ...this.view, now };
    this.changed();
  }

  /** Only what two looks in a row agree on, or the words would flicker. */
  private show(sees: WatchView['sees']): void {
    const twice = sees === this.seeing || sees === null;
    this.seeing = sees;
    if (!twice || sees === this.view.sees) return;
    this.view = { ...this.view, sees };
    this.changed();
  }
}
