/**
 * The sun behind the name. The light is worked out, not painted: a small dark picture holds only the sun, with the
 * letters and the houses cut out of it, and is smeared outwards from the sun. So it leaks exactly where they meet.
 */
export interface Sun { x: number; y: number; r: number; /** 0 to 1. */ power: number }

const FONT = (size: number) => `400 ${size}px "Instrument Serif", "Times New Roman", serif`;
const NAME = [...'NERV'];
const TRACK = 0.035;
/** The height of a capital in this typeface. */
const CAP = 0.71;

/**
 * Where each letter stands: as wide as fits, with the gap between E and R in the middle, where the sun is. `high`:
 * how high the letters have to be to look over the towers of an upright screen, which stretches them.
 */
export function setName(ctx: CanvasRenderingContext2D, W: number, H: number, high = 0) {
  ctx.font = FONT(100);
  const wide = NAME.map((c) => ctx.measureText(c).width);
  const half = Math.max(wide[0]! + wide[1]!, wide[2]! + wide[3]!) + 100 * TRACK * 1.5;
  const size = 100 * Math.min((W * (W < 768 ? 0.46 : 0.41)) / half, (H * 0.56) / 100);
  const k = size / 100, gap = size * TRACK;
  const e = W / 2 - gap / 2 - wide[1]! * k, r = W / 2 + gap / 2;
  const stretch = Math.max(1, high / (size * CAP));
  return { size, stretch, cap: size * CAP * stretch, x: [e - gap - wide[0]! * k, e, r, r + wide[2]! * k + gap] };
}
export type Name = ReturnType<typeof setName>;

/** Colours that change across the letters are measured from their foot, before the stretch. */
function letters(ctx: CanvasRenderingContext2D, name: Name, base: number, how: 'fill' | 'stroke') {
  ctx.font = FONT(name.size);
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.translate(0, base);
  ctx.scale(1, name.stretch);
  NAME.forEach((c, i) => (how === 'fill' ? ctx.fillText(c, name.x[i]!, 0) : ctx.strokeText(c, name.x[i]!, 0)));
  ctx.restore();
}

export function drawSky(ctx: CanvasRenderingContext2D, W: number, H: number, dawn: number) {
  // The morning comes up from below. The night behind it is filled too: light on nothing would come out black.
  ctx.globalAlpha = Math.min(1, dawn * 1.6);
  ctx.fillStyle = '#120f55';
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  const from = (1 - dawn) * H * 1.02;
  const g = ctx.createLinearGradient(0, from, 0, from + H);
  for (const [at, c] of [[0, 'rgba(18,15,85,0)'], [0.2, '#31198a'], [0.42, '#6d2aa6'], [0.6, '#b93aa6'], [0.74, '#f0647e'], [0.86, '#ffb45e']] as const) g.addColorStop(at, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, from, W, H);
}

export function drawSun(ctx: CanvasRenderingContext2D, s: Sun) {
  const halo = ctx.createRadialGradient(s.x, s.y, s.r * 0.7, s.x, s.y, s.r * 2.6);
  halo.addColorStop(0, `rgba(255,170,110,${0.55 * s.power})`);
  halo.addColorStop(1, 'rgba(230,80,170,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(s.x - s.r * 2.6, s.y - s.r * 2.6, s.r * 5.2, s.r * 5.2);
  const g = ctx.createLinearGradient(0, s.y - s.r, 0, s.y + s.r);
  g.addColorStop(0, '#ff9d52');
  g.addColorStop(0.45, '#ff5f7c');
  g.addColorStop(1, '#c42fae');
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = g;
  // An old poster's sun: whole above, and cut into bands that get thinner towards the bottom.
  const band = s.r * 0.2;
  let y = s.y + s.r * 0.08;
  ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, y - s.y + s.r);
  for (let i = 0; i < 6; i++) {
    const gap = s.r * (0.022 + i * 0.014);
    ctx.fillRect(s.x - s.r, y + gap, s.r * 2, band - gap);
    y += band;
  }
  ctx.restore();
}

/** The name in gold on a purple block. It is drawn once for each size: seventeen layers of letters are too many for a frame. */
let block: { size: number; cap: number; W: number; dpr: number; art: HTMLCanvasElement } | null = null;
function cast(name: Name, W: number, dpr: number) {
  if (block && block.size === name.size && block.cap === name.cap && block.W === W && block.dpr === dpr) return block.art;
  const art = document.createElement('canvas');
  art.width = Math.ceil(W * dpr);
  art.height = Math.ceil((name.cap + name.size * 0.19) * dpr);
  const c = art.getContext('2d')!;
  c.scale(dpr, dpr);
  const base = name.cap + name.size * 0.09;
  c.fillStyle = '#35127c';
  for (let i = Math.round(name.size * 0.055); i > 0; i -= 1) {
    c.save();
    c.translate(i * 0.75, i);
    letters(c, name, base, 'fill');
    c.restore();
  }
  const g = c.createLinearGradient(0, -name.size * CAP, 0, 0);
  g.addColorStop(0, '#fff07a');
  g.addColorStop(0.5, '#ffd23c');
  g.addColorStop(1, '#ff9f38');
  c.fillStyle = g;
  letters(c, name, base, 'fill');
  block = { size: name.size, cap: name.cap, W, dpr, art };
  return art;
}

/** The name, nearly white along the edges that the sun touches. */
export function drawName(ctx: CanvasRenderingContext2D, name: Name, base: number, s: Sun, W: number, dpr: number) {
  ctx.drawImage(cast(name, W, dpr), 0, base - name.cap - name.size * 0.09, W, name.cap + name.size * 0.19);
  const edge = ctx.createRadialGradient(s.x, (s.y - base) / name.stretch, 0, s.x, (s.y - base) / name.stretch, s.r * 3);
  edge.addColorStop(0, `rgba(255,253,235,${s.power})`);
  edge.addColorStop(0.5, `rgba(255,246,190,${0.8 * s.power})`);
  edge.addColorStop(1, `rgba(255,236,150,${0.3 * s.power})`);
  ctx.strokeStyle = edge;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, name.size * 0.008);
  letters(ctx, name, base, 'stroke');
}

/** Keeps the small pictures that the light is made in. */
export function makeLight() {
  const [a, b, mask] = [0, 1, 2].map(() => document.createElement('canvas')) as [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];

  return (ctx: CanvasRenderingContext2D, W: number, H: number, s: Sun, name: Name, base: number, houses: (c: CanvasRenderingContext2D) => void) => {
    if (s.power <= 0) return;
    const w = W < 768 ? 260 : 420, k = w / W, h = Math.round(H * k);
    for (const c of [a, b, mask]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }

    const m = mask.getContext('2d')!;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, w, h);
    m.setTransform(k, 0, 0, k, 0, 0);
    houses(m);
    m.globalAlpha = 1;
    m.fillStyle = '#000';
    letters(m, name, base, 'fill');
    m.globalCompositeOperation = 'source-in';
    m.fillRect(0, 0, W, H);

    let from = a, to = b;
    const c = from.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    const x = s.x * k, y = s.y * k, r = s.r * k;
    const g = c.createRadialGradient(x, y, 0, x, y, r * 1.12);
    g.addColorStop(0, '#ffdf9a');
    g.addColorStop(0.7, '#ffb060');
    g.addColorStop(0.9, '#e05a80');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.drawImage(mask, 0, 0);

    // Each pass smears twice as far as the one before: seven passes make rays of a hundred and twenty-eight steps.
    for (let i = 0; i < 7; i++) {
      const f = 1 + 0.011 * 2 ** i;
      const t = to.getContext('2d')!;
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = 'copy';
      t.globalAlpha = 1;
      t.drawImage(from, 0, 0);
      t.globalCompositeOperation = 'source-over';
      t.globalAlpha = 0.5;
      t.drawImage(from, x - x * f, y - y * f, w * f, h * f);
      [from, to] = [to, from];
    }
    ctx.globalCompositeOperation = 'screen';
    ctx.imageSmoothingQuality = 'high';
    // Enough to spill over the letters, and not so much that they cannot be read.
    const much = s.power * (W < 768 ? 0.5 : 0.7);
    ctx.globalAlpha = much;
    ctx.drawImage(from, 0, 0, W, H);
    ctx.globalAlpha = 1;
    flare(ctx, W, H, s);
    ctx.globalCompositeOperation = 'source-over';
  };
}

/** What a lens adds: a flat streak through the gap, and a few pale discs on a line away from it. */
function flare(ctx: CanvasRenderingContext2D, W: number, H: number, s: Sun) {
  const glow = (x: number, y: number, r: number, stops: Array<[number, string]>, flat = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, flat);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, c] of stops) g.addColorStop(at, c);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const p = s.power, y = s.y - s.r * 0.3;
  glow(s.x, y, W * 0.48, [[0, `rgba(255,226,190,${0.8 * p})`], [0.25, `rgba(255,150,170,${0.35 * p})`], [1, 'rgba(180,90,255,0)']], 0.012);
  glow(s.x, y, s.r * 0.8, [[0, `rgba(255,246,222,${0.7 * p})`], [0.1, `rgba(255,214,160,${0.28 * p})`], [1, 'rgba(255,140,120,0)']]);
  const far = Math.hypot(W, H) * 0.5, [dx, dy] = [0.83, 0.56];
  for (const [at, r, c] of [[0.36, 0.1, '255,150,190'], [0.52, 0.22, '190,120,255'], [0.66, 0.07, '255,214,160'], [0.88, 0.34, '255,120,170'], [-0.42, 0.14, '160,130,255'], [-0.66, 0.24, '255,150,170']] as const) {
    glow(s.x + dx * far * at, y + dy * far * at, s.r * r * 1.5, [[0, `rgba(${c},${0.1 * p})`], [0.86, `rgba(${c},${0.2 * p})`], [0.95, `rgba(${c},${0.32 * p})`], [1, `rgba(${c},0)`]]);
  }
}
