/**
 * The way through the front page, driven by the scroll bar alone: over the city, in at the lit window, along the
 * table, into the voice, out to the street, up the tower, and back over the city as the sun comes up. One line of light goes all the way.
 *
 * Time `t` is counted in screens. Everything is worked out from `t`, so scrolling back plays it backwards.
 */

import { drawName, drawSky, drawSun, makeLight, setName, type Name } from './sunrise';

/** Where the room is on the sheets of public/art, which are 1920 by 1080, and where home.svg was cut out of them. */
const ROOM = { x: 864, y: 704, w: 192, h: 118 };
/** The pane in the window, as large as it is drawn. */
const GLASS = { w: 640, h: 400 };
const HOME = { x: 820, y: 520, w: 320, h: 560 };
/** The tower with the room is laid out this much larger and made small, so that it is still sharp close by. */
const FINE = 4;
/** public/art/tower.svg. */
const TOWER = { w: 480, h: 190 + 13 * 118 + 10, floor: 118, foot: 10, middle: 0.45 };
/** On an upright screen the city stands closer together, and this many units of it fill the width. */
const TALL = { below: 0.75, wide: 740, most: 1000, high: 0.68 };
/** Where the foot of the name is behind the towers, on their sheet: `foot` and the height it needs for an upright screen, `wide` for others. */
const NAME = { high: 370, foot: 640, wide: 888 };
/** Where the tower stands in the city at the end, and how large, on the same sheets. */
const PLACE = { x: 777, size: 0.25 };
/** How far away each sheet of the city is. The camera goes past whatever is nearer than the room. */
const DEPTH: Record<string, number> = { clouds: 9, far: 7, mid: 3.4, towers: 2.15, home: 2, near: 1.5, fore: 1.15 };

/** The timetable, in screens. */
const PERSON = 0.75;
const MOOD = 0.85;
const A = {
  inside: 1.8,
  people: 2.3,
  leave: 2.3 + 3 * PERSON,
  voice: 3.25 + 3 * PERSON,
  quiet: 3.25 + 3 * PERSON + 4 * MOOD,
};
const B = { out: A.quiet };
const C = { rise: B.out + 0.45, zoom: B.out + 1.9, climb: B.out + 2.7, roof: B.out + 5.5 };
const D = { back: C.roof + 0.25, up: C.roof + 2.05 };
const END = D.up + 0.3;

/** How long the ride is, in screens. */
export const SCREENS = END + 1;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const soft = (p: number) => p * p * (3 - 2 * p);
const out = (p: number) => 1 - (1 - p) ** 3;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
/** In over `f` from `a`, out over `f` before `b`. */
const during = (t: number, a: number, b: number, f = 0.16) => soft(Math.min(seg(t, a, a + f), 1 - seg(t, b - f, b)));

/**
 * How each mood looks as a voice. All of them are one wave with other settings, so that one turns into the next by
 * changing its pace, as a voice does. Two finished waves laid over each other would cancel out halfway.
 */
interface Voice { /** Ripples, and how fast they run. */ fine: number; run: number; /** Swells, and how fast they pass. */ wide: number; pass: number; /** Above 1: short bursts with silence between. */ sharp: number; /** How far it falls silent between swells. */ deep: number; size: number }
const VOICES: Voice[] = [
  { fine: 70, run: 5, wide: 13, pass: 0.9, sharp: 8, deep: 1, size: 0.46 },
  { fine: 44, run: 6, wide: 12, pass: 2, sharp: 1, deep: 0.7, size: 1 },
  { fine: 112, run: 11, wide: 27, pass: 2.2, sharp: 1.1, deep: 1, size: 0.72 },
  { fine: 33, run: 3.4, wide: 18, pass: 1.4, sharp: 1, deep: 0.12, size: 0.58 },
];
function between(m: number): Voice {
  const i = Math.min(VOICES.length - 2, Math.floor(m)), p = m - i, a = VOICES[i]!, b = VOICES[i + 1]!;
  const even = (k: keyof Voice) => a[k] * (b[k] / a[k]) ** p;
  // A breath between two voices.
  return { fine: even('fine'), run: even('run'), wide: even('wide'), pass: even('pass'), sharp: even('sharp'), deep: mix(a.deep, b.deep, p), size: mix(a.size, b.size, p) * (1 - 0.4 * Math.sin(Math.PI * p) ** 2) };
}

/** Counts the places in `at` that `t` has gone past, and moves softly from one number to the next. */
const steps = (t: number, at: number[], w = 0.17) => at.reduce((n, a) => n + soft(seg(t, a - w, a + w)), 0);

/**
 * A number with weight: it sets off and comes to rest gently, however roughly the wheel was turned. It always ends
 * where the scroll says, so the ride still runs both ways.
 */
function glide(rate: number) {
  let speed = 0;
  const g = {
    at: NaN,
    moving: false,
    to(target: number, dt: number) {
      if (!dt || Number.isNaN(g.at)) { g.at = target; speed = 0; }
      const off = g.at - target, pull = (speed + rate * off) * dt, e = Math.exp(-rate * dt);
      speed = (speed - rate * pull) * e;
      g.at = target + (off + pull) * e;
      g.moving = Math.abs(g.at - target) > 0.0005 || Math.abs(speed) > 0.002;
      if (!g.moving) { g.at = target; speed = 0; }
      return g.at;
    },
  };
  return g;
}

const all = (root: ParentNode, name: string) => [...root.querySelectorAll<HTMLElement>(`[data-j="${name}"]`)];

function show(el: HTMLElement | undefined, o: number, y = 0) {
  if (!el) return;
  el.style.opacity = o.toFixed(3);
  el.style.transform = y ? `translate3d(0,${y.toFixed(1)}px,0)` : '';
}

/** Words that take turns in one place: `d` is how far away their turn is. They pass by, and never stand on each other. */
function turn(el: HTMLElement | undefined, d: number, far: number) {
  if (!el) return;
  const near = soft(seg(1 - Math.abs(d), 0.4, 1));
  el.style.opacity = near.toFixed(3);
  el.style.transform = `translate3d(${(clamp(d, -1, 1) * far).toFixed(2)}px,0,0)`;
}

/** How large one unit of the sheets is on a screen of this size. */
function unit(W: number, H: number) {
  if (W / H < TALL.below) return Math.max(Math.min(W / TALL.wide, (H * TALL.high) / 1080), W / TALL.most);
  return Math.max(W, (H * 0.8 * 16) / 9) / 1920;
}

/** Follows a number that jumps, such as a wheel's, and calls `draw` until it has caught up. */
function follow(target: () => number, draw: (v: number, seconds: number) => boolean) {
  let at = target();
  let last = 0;
  let frame = 0;
  const tick = (now: number) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    const to = target();
    // A jump by a link is a cut, not a ride.
    at = Math.abs(to - at) > 2 ? to : at + (to - at) * (1 - Math.exp(-dt * 11));
    if (Math.abs(to - at) < 0.0004) at = to;
    const alive = draw(at, now / 1000);
    if (at !== to || alive) frame = requestAnimationFrame(tick);
    else frame = last = 0;
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
  draw(at, 0);
  addEventListener('scroll', wake, { passive: true });
  return { wake, stop: () => { cancelAnimationFrame(frame); removeEventListener('scroll', wake); } };
}

/**
 * Paints the city on one canvas. Layers moved by the browser lost parts of their picture on the way back from
 * a close view, and a canvas is painted whole every time. Each sheet is drawn once from its SVG and then only scaled.
 */
function painter(canvas: HTMLCanvasElement, holders: HTMLElement[], towers: HTMLImageElement[], wake: () => void) {
  const own = canvas.getContext('2d')!;
  let ctx = own;
  const sheets = holders.map((el) => ({ name: el.dataset.sheet!, img: el.querySelector('img')!, art: null as HTMLCanvasElement | null, x: 0, y: 0, w: 0, h: 0 }));
  let whole = 0;
  let W = 0, H = 0, k = 1, dpr = 1, later = 0;
  let name: Name | null = null;
  let block: HTMLCanvasElement | null = null;
  const light = makeLight();
  const middle = { x: ROOM.x + ROOM.w / 2, y: ROOM.y + ROOM.h / 2 };

  function prepare(s: (typeof sheets)[number]) {
    if (!s.img.complete || !s.img.naturalWidth || !W) return;
    const home = s.name === 'home';
    const from = home ? HOME : { x: 0, y: 0, w: 1920, h: 1080 };
    // Only what can come into view, with a little to spare: a phone shows a third of the sheet.
    const half = Math.min(960, (W / k) * 0.6);
    s.x = home ? HOME.x : 960 - half;
    s.w = home ? HOME.w : half * 2;
    s.y = from.y;
    s.h = from.h;
    const fine = Math.min(k * dpr * (home ? FINE : 1), (home ? 1600 : 3000) / s.w);
    const art = document.createElement('canvas');
    art.width = Math.ceil(s.w * fine);
    art.height = Math.ceil(s.h * fine);
    art.getContext('2d')!.drawImage(s.img, (from.x - s.x) * fine, 0, from.w * fine, from.h * fine);
    s.art = art;
    wake();
  }
  /** The tower with its lights on, in one picture. */
  function raise() {
    if (block || !W || towers.some((i) => !i.complete || !i.naturalWidth)) return;
    const c = document.createElement('canvas');
    c.width = 480 * Math.min(2, dpr * 1.2);
    c.height = (c.width * TOWER.h) / TOWER.w;
    for (const i of towers) c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    block = c;
    wake();
  }
  // The name is written in the page's own letters, which come a little later than the page.
  void document.fonts.load('400 100px "Instrument Serif"', 'NERV').then(() => { name = null; wake(); }, () => undefined);
  const loaded = sheets.map((s) => {
    const f = () => prepare(s);
    s.img.addEventListener('load', f);
    return () => s.img.removeEventListener('load', f);
  });
  for (const i of towers) {
    i.addEventListener('load', raise);
    loaded.push(() => i.removeEventListener('load', raise));
  }

  return {
    lay(w: number, h: number, unit: number) {
      const density = Math.min(2, devicePixelRatio || 1);
      if (w === W && h === H && unit === k && density === dpr) return;
      [W, H, k, dpr] = [w, h, unit, density];
      name = null;
      raise();
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      // While a window is being pulled larger the old pictures do.
      clearTimeout(later);
      if (sheets.some((s) => s.art)) later = window.setTimeout(() => sheets.forEach(prepare), 160);
      else sheets.forEach(prepare);
    },
    /** `x`, `y`: where the middle of the room is on the screen. Returns how far the city has come up. */
    paint(x: number, y: number, cam: number) {
      // It comes up as one picture, with every house in its place, and not sheet by sheet. A sheet that cannot be
      // had is not waited for.
      if (!whole && sheets.every((s) => s.art || (s.img.complete && !s.img.naturalWidth))) whole = performance.now();
      if (!whole) return 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (const s of sheets) {
        const z = DEPTH[s.name]!;
        if (!s.art || cam >= z * 0.93) continue;
        const f = (k * z) / (z - cam);
        ctx.globalAlpha = z < DEPTH.home! ? 1 - seg(cam / z, 0.62, 0.92) : 1;
        ctx.drawImage(s.art, x + (s.x - middle.x) * f, y + (s.y - middle.y) * f, s.w * f, s.h * f);
      }
      return clamp((performance.now() - whole) / 450);
    },
    /**
     * The way back: `q` from the roof of the tower, 0, to the whole city in the morning, 1. `from` is where the
     * tower was left: its middle, its top and its width.
     */
    ending(q: number, from: { x: number; top: number; w: number }) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const upright = W / H < TALL.below;
      name ??= setName(ctx, W, H, upright ? NAME.high * k : 0);
      const e = soft(seg(q, 0, 0.72)), risen = out(seg(q, 0.1, 0.8)), day = soft(seg(q, 0.4, 1));
      const last = TOWER.w * PLACE.size * k;
      const w = from.w * (last / from.w) ** e;
      const away = w / last;
      // Low enough for the city to hide the lower half of the name.
      const base = H - (1080 - (upright ? NAME.foot : NAME.wide)) * k + (1 - soft(seg(q, 0.12, 0.8))) * H * 0.95;
      const sun = { x: W / 2, r: Math.min(W * 0.27, H * 0.235), y: 0, power: soft(seg(q, 0.5, 1)) };
      sun.y = mix(H * 1.3, base - name.cap * 0.93, day);

      const sheet = (c: CanvasRenderingContext2D, s: (typeof sheets)[number]) => {
        if (!s.art) return;
        const z = DEPTH[s.name === 'home' ? 'towers' : s.name]!;
        const f = k * away ** (0.9 / z), down = (1 - risen) * H * (0.8 + 0.6 / z);
        const x = W / 2 + (s.x - 960) * f, y = H + (s.y - 1080) * f + down;
        c.drawImage(s.art, x, y, s.w * f, s.h * f);
        if (s.name !== 'home') return;
        const rx = W / 2 + (ROOM.x - 960) * f, ry = H + (ROOM.y - 1080) * f + down;
        const g = c.createLinearGradient(0, ry, 0, ry + ROOM.h * f);
        g.addColorStop(0, '#ffd0b8');
        g.addColorStop(0.55, '#ff9fb0');
        g.addColorStop(1, '#d65aa8');
        c.fillStyle = g;
        c.fillRect(rx + f, ry + f, (ROOM.w - 2) * f, (ROOM.h - 2) * f);
      };
      const houses = (c: CanvasRenderingContext2D) => {
        for (const s of sheets) {
          if (s.name === 'home' && block) c.drawImage(block, mix(from.x, W / 2 + (PLACE.x - 960) * k, e) - w * TOWER.middle, mix(from.top, H - (last * TOWER.h) / TOWER.w, e), w, (w * TOWER.h) / TOWER.w);
          if (DEPTH[s.name]! < 3) sheet(c, s);
        }
      };
      drawSky(ctx, W, H, soft(seg(q, 0.05, 0.6)));
      drawSun(ctx, sun);
      drawName(ctx, name, base, sun, W, dpr);
      for (const s of sheets) if (DEPTH[s.name]! >= 3) sheet(ctx, s);
      houses(ctx);
      light(ctx, W, H, sun, name, base, houses);
      // The foot of the city goes over into the end of the page.
      const foot = ctx.createLinearGradient(0, H * 0.8, 0, H);
      foot.addColorStop(0, 'rgba(18,10,64,0)');
      foot.addColorStop(1, `rgba(18,10,64,${soft(seg(q, 0.3, 0.9))})`);
      ctx.fillStyle = foot;
      ctx.fillRect(0, H * 0.8, W, H * 0.2);
    },
    /**
     * The first sunrise makes the graphics card prepare a good deal, a quarter of a second at a time. This has it
     * done out of sight while the page stands still.
     */
    warm() {
      if (!block || sheets.some((s) => !s.art)) return false;
      const aside = document.createElement('canvas');
      aside.width = canvas.width;
      aside.height = canvas.height;
      ctx = aside.getContext('2d')!;
      for (const q of [0.2, 0.6, 1]) this.ending(q, { x: W * 0.7, top: H * 0.4, w: 420 });
      ctx = own;
      own.globalAlpha = 0.01;
      own.drawImage(aside, 0, 0, 2, 2);
      own.globalAlpha = 1;
      return true;
    },
    stop() { clearTimeout(later); loaded.forEach((f) => f()); },
  };
}

/** Starts the ride in `section`. Returns what ends it. */
/**
 * The window from outside: evening light on the pane, and over it the shine and the dark towards the frame. Two
 * pictures, made once, because gradients of the browser were drawn again on the way and made the ride stumble.
 */
function glaze(pane: HTMLCanvasElement, glass: HTMLCanvasElement) {
  const { w, h } = GLASS;
  for (const c of [pane, glass]) { c.width = w; c.height = h; }
  const a = pane.getContext('2d')!, b = glass.getContext('2d')!;
  const lamp = a.createLinearGradient(0, 0, 0, h);
  for (const [at, c] of [[0, '#ffd0b8'], [0.55, '#ff9fb0'], [1, '#d65aa8']] as const) lamp.addColorStop(at, c);
  a.fillStyle = lamp;
  a.fillRect(0, 0, w, h);
  for (const [from, to, much] of [[0.2, 0.33, 0.34], [0.38, 0.42, 0.2]] as const) {
    b.fillStyle = `rgba(255,255,255,${much})`;
    b.beginPath();
    b.moveTo(w * from, 0);
    b.lineTo(w * to, 0);
    b.lineTo(w * to - h * 0.42, h);
    b.lineTo(w * from - h * 0.42, h);
    b.fill();
  }
  b.translate(w / 2, h / 2);
  b.scale(w * 0.72, h * 0.76);
  const edge = b.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, c] of [[0.48, 'rgba(38,12,92,0)'], [0.82, 'rgba(38,12,92,0.5)'], [1, 'rgba(28,10,78,0.85)']] as const) edge.addColorStop(at, c);
  b.fillStyle = edge;
  b.fillRect(-1, -1, 2, 2);
}

export function startJourney(section: HTMLElement): () => void {
  const stage = all(section, 'stage')[0]!;
  const one = (name: string) => all(stage, name)[0]!;
  const sheets = all(stage, 'sheet');
  const [sky, hero, room, dim, panelIntro, voice, kinds, backdrop, street, labels, towerBox, tower, lit, climb, ground, glass, pane, veil] =
    ['sky', 'hero', 'room', 'dim', 'panel-intro', 'voice', 'kinds', 'backdrop', 'street', 'labels', 'tower-box', 'tower', 'lit', 'climb', 'ground', 'glass', 'pane', 'veil'].map(one) as HTMLElement[];
  const people = all(stage, 'person');
  const shades = all(stage, 'shade');
  const asks = all(stage, 'asks');
  const said = all(stage, 'said');
  const replies = all(stage, 'reply');
  const houses = all(stage, 'house');
  const weeks = all(stage, 'week');
  // Painted, like the city: as SVG the line cost a tenth of a second at the moment when it began to wave.
  const line = stage.querySelector<HTMLCanvasElement>('.thread')!;
  const pen = line.getContext('2d')!;
  const canvas = stage.querySelector<HTMLCanvasElement>('.city-j')!;
  const view = all(stage, 'view')[0]!;
  const crowd = all(stage, 'people')[0]!;
  glaze(pane as HTMLCanvasElement, glass as HTMLCanvasElement);
  let wake = () => {};
  const paints = painter(canvas, sheets, [...stage.querySelectorAll<HTMLImageElement>('.tower img')], () => wake());

  // Who is being looked at: -1 for all three, then 0, 1 and 2. And which mood is heard, and answered a little later.
  const look = glide(8), heard = glide(7), answered = glide(5);
  const LOOKS = [A.people, A.people + PERSON, A.people + 2 * PERSON, A.leave + 0.1];
  const TURNS = [A.voice - 0.1, ...[1, 2, 3].map((i) => A.voice + i * MOOD), A.quiet + 0.2];
  /** Where the ripples and the swells of the voice have got to. Added up, because their pace changes. */
  let ripple = 0, swell = 0, then = 0, was = NaN;

  let W = 0, H = 0, S = 0, phone = false;
  let win = { x: 0, y: 0, w: 0, h: 0 };
  let table = 0, voiceY = 0, amp = 0, tall = 0, groundY = 0, plot = 0, streetL = 0, pan = 0, TW = 0, TH = 0;

  function measure() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    S = hero!.clientHeight; // What is left when a phone shows its address bar.
    phone = W < 768;
    const k = unit(W, H);
    win = { x: W / 2 + (ROOM.x + ROOM.w / 2 - 960) * k, y: H - (1080 - ROOM.y - ROOM.h / 2) * k, w: ROOM.w * k, h: ROOM.h * k };
    paints.lay(W, H, k);
    table = Math.round(S * 0.88);
    voiceY = Math.round(S * (phone ? 0.52 : 0.53));
    amp = Math.min(S * 0.095, 92);
    groundY = Math.round(S * (phone ? 0.84 : 0.8));
    plot = phone ? 116 : clamp(W / 9.4, 124, 176);
    const total = plot * houses.length;
    streetL = total < W - 40 ? (W - total) / 2 : 20;
    pan = Math.min(0, W - 20 - total - streetL);
    TW = phone ? Math.min(300, W * 0.74) : 420;
    TH = (TW * TOWER.h) / TOWER.w;
    for (const [name, v] of Object.entries({ table, 'voice-y': voiceY, amp, ground: groundY, plot, 'tower-w': TW })) stage.style.setProperty(`--${name}`, `${v}px`);
    tall = people[0]!.offsetHeight;
    const fine = Math.min(2, devicePixelRatio || 1);
    line.width = Math.round(W * fine);
    line.height = Math.round(H * fine);
    pen.setTransform(fine, 0, 0, fine, 0, 0);
    pen.lineCap = pen.lineJoin = 'round';
  }

  function city(t: number) {
    const p = soft(seg(t, 0, A.inside));
    // Slowly at first, so that the title can leave.
    const end = Math.max(W / win.w, H / win.h) * 1.04;
    const near = Math.exp(Math.log(end) * p ** 1.25);
    const cam = DEPTH.home! * (1 - 1 / near);
    const toX = (W / 2 - win.x) * p, toY = (H / 2 - win.y) * p;
    const over = t >= A.inside;
    canvas.style.visibility = over ? 'hidden' : 'visible';
    const up = over ? 1 : paints.paint(win.x + toX, win.y + toY, cam);
    canvas.style.opacity = t < D.back ? up.toFixed(3) : '1';
    // The room is drawn at its full size and made small, never the other way round: it stays sharp. A window of
    // another shape than the screen shows the part with the faces, and the rest comes in as it opens.
    const rw = Math.min(W, win.w * near), rh = Math.min(H, win.h * near);
    const scale = Math.min(1, Math.max(rw / W, rh / H));
    const seen = rh / scale, first = Math.min(H, win.h / Math.max(win.w / W, win.h / H));
    const open = first < H ? clamp((seen - first) / (H - first)) : 1;
    const low = Math.max(seen, mix(Math.min(H, table + H * 0.02, table - tall * 1.08 + seen), H, open));
    const dx = win.x + toX - W / 2, dy = win.y + toY - H / 2 - scale * (low - seen / 2 - H / 2);
    room!.style.transform = over ? '' : `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${scale.toFixed(5)})`;
    const cx = Math.max(0, (W - rw / scale) / 2);
    if (!over) room!.style.clipPath = `inset(${(low - seen).toFixed(1)}px ${cx.toFixed(1)}px ${(H - low).toFixed(1)}px)`;
    // From the street the window is lit glass, with somebody faintly behind it. It clears as we come up to it.
    const clear = soft(seg(t, 0.6, 1.4));
    glass!.style.visibility = pane!.style.visibility = over ? 'hidden' : 'visible';
    if (!over) {
      // Drawn once, and only stretched: drawing it anew for every frame made the ride stumble.
      for (const el of [glass!, pane!]) el.style.transform = `translate3d(${cx.toFixed(1)}px,${(low - seen).toFixed(1)}px,0) scale(${((W - 2 * cx) / GLASS.w).toFixed(4)},${(seen / GLASS.h).toFixed(4)})`;
      pane!.style.opacity = (0.93 * (1 - clear)).toFixed(3);
      glass!.style.opacity = (1 - soft(seg(t, 0.9, A.inside))).toFixed(3);
    }
    show(hero, 1 - seg(t, 0.08, 0.5), -90 * seg(t, 0, 0.6));
    hero!.style.pointerEvents = t > 0.35 ? 'none' : '';
    return up;
  }

  function panel(t: number, up: number) {
    // The edge of the table rises and takes the view with it: the three sink behind it, as the sun does.
    const p = seg(t, A.leave, A.leave + 0.8), sink = soft(p);
    const deep = Math.max(0, tall * 1.18 - (table - voiceY)) * sink;
    const gone = soft(seg(p, 0.6, 1));
    room!.style.opacity = up.toFixed(3);
    // Covered with the ground behind it, which looks the same as fading and costs nothing: a fade of the whole room
    // while the wave cuts it held the ride up for a tenth of a second.
    veil!.style.opacity = gone.toFixed(3);
    room!.style.visibility = gone === 1 ? 'hidden' : 'visible';
    // A quiet ground for the words, until the line falls to the street and the sky is back.
    dim!.style.opacity = t < A.inside ? '0' : (1 - soft(seg(t, B.out, C.rise + 0.3))).toFixed(3);
    // Attention goes from one to the next like a lamp being turned: as one grows dark the other grows light.
    const g = look.at, asking = clamp(g + 1);
    const lit = (i: number) => soft(clamp(1 - Math.abs(g - i)));
    const side = (clamp(g, 0, 2) - 1) * soft(asking);
    crowd.style.transform = `translate3d(${(-side * W * (phone ? 0.05 : 0.022)).toFixed(2)}px,${deep.toFixed(1)}px,0)`;
    view.style.transform = `translate3d(${(-side * W * 0.01).toFixed(2)}px,${(deep * 0.8).toFixed(1)}px,0) scale(1.04)`;
    show(panelIntro, Math.min(soft(seg(t, A.inside - 0.1, A.inside + 0.1)), soft(seg(-g, 0.4, 1))), 24 * (1 - seg(t, A.inside - 0.1, A.inside + 0.2)) - 24 * asking);
    people.forEach((el, i) => {
      const on = lit(i);
      shades[i]!.style.opacity = (0.66 * soft(asking) * (1 - on)).toFixed(3);
      el.style.transform = `translate3d(${(clamp(i - g, -1, 1) * asking * (1 - on) * W * (phone ? 0.02 : 0.008)).toFixed(2)}px,0,0) scale(${(1 + 0.09 * on).toFixed(4)})`;
      turn(asks[i], i - g, Math.min(W * 0.2, 220));
    });
  }

  function speech(t: number) {
    show(voice, Math.min(seg(t, A.voice - 0.4, A.voice - 0.1), 1 - seg(t, A.quiet, A.quiet + 0.3)));
    const far = Math.min(W * 0.22, 240);
    said.forEach((el, i) => turn(el, i - heard.at, far));
    replies.forEach((el, i) => turn(el, i - answered.at, far * 0.6));
  }

  function streets(t: number) {
    const on = t > B.out && t < C.climb + 0.4;
    for (const el of [street!, labels!]) el.style.visibility = on ? 'visible' : 'hidden';
    show(kinds, during(t, B.out + 0.35, C.zoom + 0.2, 0.25), 20 * (1 - seg(t, B.out + 0.35, B.out + 0.65)));

    const q = soft(seg(t, C.zoom, C.climb));
    const s0 = (plot * 0.94) / TW;
    const s = Math.exp(Math.log(s0) * (1 - q));
    const slide = pan * soft(seg(t, C.rise + 0.3, C.zoom));
    const own = plot * (houses.length - 0.5); // The tower's own plot is the last one, and left empty.
    const slot = streetL + slide + own;
    const x = mix(slot, W * (phone ? 0.5 : 0.71), q);

    // Up the tower: one floor for each week.
    const floors = seg(t, C.climb, C.roof - 0.25) * weeks.length;
    const up = seg(t, C.roof - 0.25, C.roof + 0.25);
    const fl = (TOWER.floor * TH) / TOWER.h;
    const eye = groundY - S * (phone ? 0.72 : 0.56);
    const lift = Math.max(0, (floors + up * 0.6) * fl - eye) * (t > C.climb ? 1 : 0);
    const y = groundY + lift;

    houses.forEach((el, i) => {
      const p = out(seg(t, C.rise + i * 0.055, C.rise + 0.45 + i * 0.055));
      el.style.transform = `translate3d(0,${((1 - p) * 101).toFixed(2)}%,0)`;
    });
    const z = s / s0;
    street!.style.transform = `translate3d(${(x - own * z).toFixed(2)}px,0,0) scale(${z.toFixed(4)})`;
    street!.style.opacity = labels!.style.opacity = (1 - seg(t, C.zoom + 0.1, C.zoom + 0.55)).toFixed(3);
    labels!.style.transform = `translate3d(${(streetL + slide).toFixed(1)}px,0,0)`;
    if (t < C.rise + 0.4) labels!.style.opacity = seg(t, C.rise + 0.1, C.rise + 0.4).toFixed(3);

    const there = t > C.rise && t < D.back;
    towerBox!.style.visibility = there ? 'visible' : 'hidden';
    if (there) {
      const p = out(seg(t, C.rise + 0.44, C.rise + 0.9));
      tower!.style.transform = `translate3d(${(x - TW * TOWER.middle * s).toFixed(2)}px,${(y - TH * s * p).toFixed(2)}px,0) scale(${s.toFixed(5)})`;
      towerBox!.style.clipPath = `inset(0 0 ${Math.max(0, H - y).toFixed(1)}px 0)`;
      // On the street every light is on. They go out from the top, and come back with the weeks.
      const whole = Math.min(weeks.length, Math.floor(floors)) + soft(seg(floors % 1, 0, 0.35)) * (floors < weeks.length ? 1 : 0);
      const level = t < C.climb ? mix(weeks.length + 1.2, 0, q) : whole + (floors >= weeks.length ? up * 1.2 : 0);
      lit!.style.clipPath = `inset(${Math.max(0, 100 - ((TOWER.foot + level * TOWER.floor) / TOWER.h) * 100).toFixed(2)}% 0 0 0)`;
    }
    const high = seg(t, C.climb, C.roof + 0.25);
    sky!.style.transform = `translate3d(0,${mix(-50, 0, high).toFixed(2)}%,0)`;
    backdrop!.style.opacity = (soft(seg(t, B.out + 0.1, C.rise + 0.4)) * 0.9).toFixed(3);
    backdrop!.style.transform = `translate3d(0,${(high * H * 0.75).toFixed(1)}px,0) scale(${(1 + 0.12 * q).toFixed(4)})`;
    backdrop!.style.visibility = t > B.out && t < D.back ? 'visible' : 'hidden';
    ground!.style.opacity = seg(t, B.out + 0.3, C.rise + 0.2).toFixed(3);
    ground!.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;

    towerBox!.style.setProperty('--clear', (1 - seg(t, C.climb - 0.4, C.climb)).toFixed(3));
    show(climb, Math.min(seg(t, C.climb - 0.25, C.climb), 1 - seg(t, D.back - 0.1, D.back + 0.2)), -70 * seg(t, D.back - 0.1, D.back + 0.25));
    // The bar on top gives up its dark ground, so that nothing cuts the light.
    document.documentElement.style.setProperty('--bar', (1 - seg(t, D.back + 0.3, D.back + 1)).toFixed(3));
    // From here on the canvas has the tower too, from the very place where it was left.
    if (t >= D.back) {
      canvas.style.visibility = 'visible';
      paints.ending(seg(t, D.back, D.up), { x, top: y - TH, w: TW });
    }
    const now = Math.min(weeks.length - 1, Math.floor(floors));
    weeks.forEach((el, i) => { el.style.opacity = i === now ? '1' : '0'; el.style.transform = `translate3d(0,${i === now ? 0 : i < now ? -18 : 18}px,0)`; });
  }

  /** The line of light: the edge of the table, the voice, the ground of the street. */
  function thread(t: number, dt: number) {
    const toVoice = soft(seg(t, A.leave, A.leave + 0.8));
    const toGround = soft(seg(t, B.out, C.rise));
    const y = mix(mix(table, voiceY, toVoice), groundY, toGround);
    const loud = Math.min(seg(t, A.leave + 0.1, A.voice), 1 - seg(t, A.quiet - 0.05, A.quiet + 0.3));
    const there = seg(t, A.inside - 0.05, A.inside + 0.15) * (1 - seg(t, C.zoom + 0.1, C.zoom + 0.5));
    line.style.opacity = there.toFixed(3);
    line.style.visibility = there ? 'visible' : 'hidden';
    if (!there) return false;
    const v = between(clamp(heard.at, 0, VOICES.length - 1));
    ripple += v.run * dt;
    swell += v.pass * dt;
    // It begins in the middle and spreads to both sides.
    const reach = t < A.voice ? loud * 1.35 : 2;
    const path = (shift: number, size: number) => {
      if (loud <= 0) return `M0 ${y.toFixed(1)}H${W}`;
      const N = phone ? 170 : 260;
      let d = '', px = 0, py = y;
      for (let i = 0; i <= N; i++) {
        const u = i / N + shift - 0.5, x = (i / N) * W;
        const rise = 1 - v.deep + v.deep * (0.5 + 0.5 * Math.sin(u * v.wide - swell)) ** v.sharp;
        const h = y + rise * Math.sin(u * v.fine - ripple) * v.size * amp * size * loud * Math.sin((Math.PI * i) / N) ** 0.8 * clamp((reach - Math.abs((2 * i) / N - 1)) * 2.8);
        // Curves through the middles, so that no corner shows.
        d += i ? `Q${px.toFixed(1)} ${py.toFixed(1)} ${((px + x) / 2).toFixed(1)} ${((py + h) / 2).toFixed(1)}` : `M0 ${h.toFixed(1)}`;
        [px, py] = [x, h];
      }
      return `${d}L${W} ${py.toFixed(1)}`;
    };
    const main = path(0, 1);
    // While it rises, the line cuts the room: above it the window, below it the front of the table, going dark.
    const cut = t >= A.inside && t < A.leave + 0.8;
    if (t >= A.inside) room!.style.clipPath = t > A.leave && cut ? `path('${main}V0H0Z')` : '';
    pen.clearRect(0, 0, W, H);
    const front = cut ? 1 - soft(seg(t, A.leave + 0.1, A.leave + 0.7)) : 0;
    if (front) {
      const wood = pen.createLinearGradient(0, y, 0, H);
      wood.addColorStop(0, '#3b1f92');
      wood.addColorStop(1, '#150b45');
      pen.globalAlpha = front;
      pen.fillStyle = wood;
      pen.fill(new Path2D(`${main}V${H}H0Z`));
    }
    const strokes: Array<[string, string, number, number]> = [[main, '#ff8fc4', 13, 0.16], [main, '#ffb7cf', 3, 1]];
    if (loud > 0) strokes.splice(1, 0, [path(0.035, 0.7), '#a88bff', 1.6, 0.6], [path(-0.05, 0.45), '#ff9fc0', 1.3, 0.45]);
    for (const [d, colour, width, much] of strokes) {
      pen.globalAlpha = much;
      pen.strokeStyle = colour;
      pen.lineWidth = width;
      pen.stroke(new Path2D(d));
    }
    return loud > 0;
  }

  /**
   * The first wave and its words cost the graphics card a fifth of a second. Pay that while the city is still
   * arriving, by drawing them once too faintly to see, and not in the middle of the ride.
   */
  const began = performance.now();
  function rehearse(t: number) {
    if (t > 0.05 || performance.now() - began > 900) return false;
    const clip = room!.style.clipPath;
    // The wave itself, at the height and in the shapes that it will have.
    thread(mix(A.leave + 0.2, A.voice + 0.1, clamp((performance.now() - began) / 700)), 0.016);
    room!.style.clipPath = clip;
    line.style.opacity = voice!.style.opacity = '0.01';
    for (const el of [...said, ...replies]) el.style.opacity = '1';
    return true;
  }

  section.classList.add('moves');
  section.style.setProperty('--screens', String(SCREENS));
  measure();
  const ride = follow(
    () => clamp(-section.getBoundingClientRect().top / H, 0, END),
    (t, time) => {
      // After a jump, or the first time, everything is simply where it belongs.
      const dt = Math.abs(t - was) < 1 ? clamp(time - then, 0.001, 0.05) : 0;
      [was, then] = [t, time];
      look.to(steps(t, LOOKS) - 1, dt);
      heard.to(steps(t, TURNS) - 1, dt);
      answered.to(steps(t, TURNS) - 1, dt);
      const up = city(t);
      panel(t, up);
      speech(t);
      streets(t);
      const speaking = thread(t, dt);
      return rehearse(t) || speaking || (up > 0 && up < 1) || look.moving || heard.moving || answered.moving;
    },
  );
  wake = ride.wake;
  // Once the city has arrived, and only while somebody is still looking at it.
  const idle = setInterval(() => {
    if (section.getBoundingClientRect().top < -H * 0.05 || paints.warm()) clearInterval(idle);
  }, 1800);
  const watch = new ResizeObserver(() => { measure(); ride.wake(); });
  watch.observe(stage);
  watch.observe(hero!);
  // The title can still be reached with the keyboard from further down: go to where it can be seen.
  const back = () => scrollTo(0, 0);
  hero!.addEventListener('focusin', back);
  return () => {
    ride.stop();
    clearInterval(idle);
    paints.stop();
    watch.disconnect();
    hero!.removeEventListener('focusin', back);
    document.documentElement.style.removeProperty('--bar');
    section.classList.remove('moves');
    for (const el of [stage, canvas, line, room!, ...stage.querySelectorAll<HTMLElement>('[data-j]')]) if (el.dataset.j === 'shade') el.style.opacity = ''; else el.removeAttribute('style');
  };
}

/** Without the ride, only its last picture is painted, once. */
export function startStill(section: HTMLElement): () => void {
  const canvas = section.querySelector<HTMLCanvasElement>('.end-j')!;
  const draw = () => {
    const [W, H] = [canvas.clientWidth, canvas.clientHeight];
    paints.lay(W, H, unit(W, H));
    paints.ending(1, { x: 0, top: 0, w: 1 });
  };
  let frame = 0;
  const wake = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
  const paints = painter(canvas, all(section, 'sheet'), [...section.querySelectorAll<HTMLImageElement>('.tower img')], wake);
  const watch = new ResizeObserver(wake);
  watch.observe(canvas);
  return () => { cancelAnimationFrame(frame); watch.disconnect(); paints.stop(); };
}
