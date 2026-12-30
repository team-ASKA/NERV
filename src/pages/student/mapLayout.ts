/**
 * Where everything on the map stands. Each area is an island, each topic a
 * place on it, and topics that build on each other lie on the shores that face
 * each other. The same topics always give the same map, so that a student gets
 * to know theirs. Pure.
 */

export interface Spot {
  id: string;
  x: number;
  y: number;
}
interface Topic {
  id: string;
  round: string;
}
interface Body extends Spot {
  area: number;
}

/** Room for a dot and its name. */
const BOX = { w: 92, h: 52 };
/** Where the islands lie, wide screens and upright ones. */
const ISLANDS = {
  wide: [[-275, -120], [275, -120], [0, 205]],
  tall: [[-75, -330], [75, 0], [-60, 330]],
} as const;

/** `aspect`: width by height of the space. */
export function layOut(topics: readonly Topic[], links: ReadonlyArray<readonly [string, string]>, aspect: number): Map<string, Spot> {
  const areas = [...new Set(topics.map((t) => t.round))];
  const home = aspect > 1.05 ? ISLANDS.wide : ISLANDS.tall;
  const centre = (a: number): readonly [number, number] => home[a % home.length]!;
  const inArea = new Map<number, number>();
  const all: Body[] = topics.map((t) => {
    const area = areas.indexOf(t.round);
    const n = inArea.get(area) ?? 0;
    inArea.set(area, n + 1);
    // A sunflower: even, and different for every place.
    const r = 34 * Math.sqrt(n + 0.5);
    const [cx, cy] = centre(area);
    return { id: t.id, area, x: cx + r * Math.cos(n * 2.39996), y: cy + r * Math.sin(n * 2.39996) };
  });
  const by = new Map(all.map((b) => [b.id, b]));
  const joined = links.flatMap(([a, b]) => (by.has(a) && by.has(b) ? [[by.get(a)!, by.get(b)!] as const] : []));
  for (let step = 0; step < 260; step++) {
    const heat = 1 - step / 260;
    for (const b of all) {
      const [cx, cy] = centre(b.area);
      b.x += (cx - b.x) * 0.03 * heat;
      b.y += (cy - b.y) * 0.045 * heat;
    }
    for (const [a, b] of joined) {
      // Weak across the water, stronger on the same island.
      const pull = (a.area === b.area ? 0.02 : 0.006) * heat;
      const dx = (b.x - a.x) * pull;
      const dy = (b.y - a.y) * pull;
      a.x += dx; a.y += dy; b.x -= dx; b.y -= dy;
    }
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i]!;
        const b = all[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        // Islands keep some water between them.
        const gap = a.area === b.area ? 1 : 1.5;
        const ox = BOX.w * gap - Math.abs(dx);
        const oy = BOX.h * gap - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        if (ox / BOX.w < oy / BOX.h) {
          const m = (dx < 0 ? -ox : ox) * 0.28;
          a.x -= m; b.x += m;
        } else {
          const m = (dy < 0 ? -oy : oy) * 0.28;
          a.y -= m; b.y += m;
        }
      }
    }
  }
  return new Map(all.map(({ id, x, y }) => [id, { id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }]));
}

/** The ideas of one topic, in an arc over its dot. */
export function around(at: { x: number; y: number }, n: number, r = 21): Array<{ x: number; y: number }> {
  const step = Math.min(0.72, 4.2 / Math.max(1, n));
  return Array.from({ length: n }, (_, i) => {
    const angle = -Math.PI / 2 + (i - (n - 1) / 2) * step;
    return { x: at.x + Math.cos(angle) * r, y: at.y + Math.sin(angle) * r };
  });
}

export interface Label {
  id: string;
  /** From the dot, in pixels of the screen. */
  dx: number;
  dy: number;
  anchor: 'start' | 'middle' | 'end';
}
export interface Rect {
  l: number;
  r: number;
  t: number;
  b: number;
}
const cuts = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/**
 * Which names fit at this size, and on which side of their dot. The most
 * important come first in `wanted`. A name that would lie on another is left
 * out, until there is more room. `edge`: left and right of the map, and `taken`
 * what is written there already, both in pixels of the screen.
 */
export function names(wanted: ReadonlyArray<{ id: string; x: number; y: number; text: string; r: number; top: number; must?: boolean }>, k: number, size = 12.5, o: { edge?: readonly [number, number]; taken?: readonly Rect[] } = {}): Map<string, Label> {
  const taken: Rect[] = wanted.map((w) => ({ l: w.x * k - w.r, r: w.x * k + w.r, t: w.y * k - w.r, b: w.y * k + w.r }));
  const [left, right] = o.edge ?? [-Infinity, Infinity];
  const out = new Map<string, Label>();
  wanted.forEach((w, n) => {
    const width = w.text.length * size * 0.54 + 4;
    const x = w.x * k;
    const y = w.y * k;
    const sides: Array<Label & { box: Rect }> = [
      { id: w.id, dx: 0, dy: w.r + size, anchor: 'middle', box: { l: x - width / 2, r: x + width / 2, t: y + w.r + 1, b: y + w.r + size + 4 } },
      { id: w.id, dx: w.r + 5, dy: size * 0.35, anchor: 'start', box: { l: x + w.r + 3, r: x + w.r + 5 + width, t: y - size * 0.6, b: y + size * 0.6 } },
      { id: w.id, dx: -w.r - 5, dy: size * 0.35, anchor: 'end', box: { l: x - w.r - 5 - width, r: x - w.r - 3, t: y - size * 0.6, b: y + size * 0.6 } },
      { id: w.id, dx: 0, dy: -w.top - 5, anchor: 'middle', box: { l: x - width / 2, r: x + width / 2, t: y - w.top - size - 5, b: y - w.top - 2 } },
    ];
    const inside = sides.filter((s) => s.box.l >= left && s.box.r <= right);
    const free = inside.find((s) => !taken.some((b, i) => i !== n && cuts(s.box, b)) && !(o.taken ?? []).some((b) => cuts(s.box, b))) ?? (w.must ? inside[0] ?? sides[0] : undefined);
    if (!free) return;
    taken.push(free.box);
    out.set(w.id, { id: w.id, dx: free.dx, dy: free.dy, anchor: free.anchor });
  });
  return out;
}
