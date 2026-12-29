/**
 * The city of the front page, drawn by us: `node scripts/art/city.mjs` writes public/art/*.svg.
 * Sheets of one size, 1920 by 1080, that the page moves at different speeds. The lit room on
 * the tower in `home` is where the camera goes in: its place is ROOM in src/pages/landing/journey.ts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'public/art';
mkdirSync(OUT, { recursive: true });

let defs, ids, seed;
const begin = (s) => { defs = []; ids = new Map(); seed = s; };
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + rnd() * (b - a);
const pick = (list) => list[Math.floor(rnd() * list.length)];
const n = (v) => String(Math.round(v * 10) / 10);

/** A gradient, written once however often it is used. Stops are colours, or [colour, place, opacity]. */
function G(dir, ...stops) {
  const key = dir + JSON.stringify(stops);
  if (!ids.has(key)) {
    const id = `g${ids.size}`;
    ids.set(key, id);
    const [x1, y1, x2, y2] = { down: [0, 0, 0, 1], right: [0, 0, 1, 0], diag: [0, 0, 1, 1], up: [0, 1, 1, 0] }[dir];
    defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map((s, i) => {
      const [c, at = i / (stops.length - 1), o] = Array.isArray(s) ? s : [s];
      return `<stop offset="${n(at * 100)}%" stop-color="${c}"${o === undefined ? '' : ` stop-opacity="${o}"`}/>`;
    }).join('')}</linearGradient>`);
  }
  return `url(#${ids.get(key)})`;
}
const poly = (pts, fill, more = '') => `<path d="M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}z" fill="${fill}"${more}/>`;
const line = (pts, color, w = 1.2, o = 1) => `<path d="M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}" fill="none" stroke="${color}" stroke-width="${w}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const rect = (x, y, w, h, fill, o = 1) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const many = (d, color, w, o) => `<path d="${d}" stroke="${color}" stroke-width="${w}" opacity="${o}" fill="none"/>`;
const across = (x, y, w, h, gap, color, o = 0.35, sw = 1.1) => { let d = ''; for (let i = y; i < y + h; i += gap) d += `M${n(x)} ${n(i)}h${n(w)}`; return many(d, color, sw, o); };
const upright = (x, y, w, h, gap, color, o = 0.8, sw = gap * 0.5) => { let d = ''; for (let i = x + gap / 2; i < x + w; i += gap) d += `M${n(i)} ${n(y)}v${n(h)}`; return many(d, color, sw, o); };
const lights = (x, y, w, h, count, s = 1) => { let o = ''; for (let i = 0; i < count; i++) { const long = rnd() < 0.55; o += rect(x + rnd() * (w - 16 * s), y + rnd() * h, (long ? 14 : 5) * s, (long ? 2.6 : 9) * s, pick(['#FF9FA6', '#FFB59E', '#F585C4'])); } return o; };
/** `home` is cut out of the big sheet, from 820, 520 on. */
const save = (name, body, w = 1920, h = 1080) => writeFileSync(`${OUT}/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${defs.join('')}</defs>${body}</svg>\n`);

const LIT = '#F28BD0';

/** A block seen a little from above: front, one side (d below 0 is on the left) and the roof. */
function block(x, top, w, { d = 40, r = 16, base = 1090, front, side, roof, rim = LIT, inner = true }) {
  const e = d > 0 ? x + w : x;
  let o = poly([[x, top], [x + w, top], [x + w, base], [x, base]], front);
  o += poly([[e, top], [e + d, top - r], [e + d, base], [e, base]], side);
  o += poly([[x, top], [x + w, top], [x + w + d, top - r], [x + d, top - r]], roof);
  if (inner && r > 9) { const k = 0.16; o += poly([[x + w * k + d * 0.25, top - r * 0.25], [x + w * (1 - k) + d * 0.25, top - r * 0.25], [x + w * (1 - k) + d * 0.75, top - r * 0.75], [x + w * k + d * 0.75, top - r * 0.75]], '#150B45', ' opacity=".75"'); }
  return o + line([[x, top], [x + w, top]], rim, 1.4, 0.75) + line([[e, top], [e + d, top - r]], rim, 1.1, 0.5);
}

/* ---------- 1 and 2: the haze behind ---------- */
function shape(x, top, w, fill, kind) {
  const b = 1090;
  const pts = {
    flat: [[x, top], [x + w, top]],
    slope: [[x, top], [x + w * 0.35, top + 10], [x + w, top + w * 0.7]],
    slopeL: [[x, top + w * 0.6], [x + w * 0.6, top], [x + w, top]],
    step: [[x, top + 46], [x + w * 0.3, top + 46], [x + w * 0.3, top], [x + w * 0.72, top], [x + w * 0.72, top + 26], [x + w, top + 26]],
    chamfer: [[x, top + 18], [x + 18, top], [x + w - 18, top], [x + w, top + 18]],
    mast: [[x, top], [x + w * 0.44, top], [x + w * 0.47, top - 120], [x + w * 0.53, top - 120], [x + w * 0.56, top], [x + w, top]],
  }[kind];
  return poly([...pts, [x + w, b], [x, b]], fill);
}
const KINDS = ['flat', 'slope', 'slopeL', 'step', 'chamfer', 'flat', 'chamfer'];

begin(11);
{
  let o = '';
  const back = G('down', '#4A2292', ['#7A2F9C', 0.45], '#8E3AA0');
  for (let x = -30; x < 1940; ) { const w = between(44, 92); const mid = 1 - Math.abs(x + w / 2 - 960) / 960; o += shape(x, between(610, 740) + mid * 40, w, back, pick(KINDS)); x += w + between(-6, 46); }
  const front = G('down', '#33187A', ['#5E2790', 0.4], '#7C3197');
  for (let x = -10; x < 1940; ) { const w = between(50, 104); const top = between(660, 800); o += shape(x, top, w, front, pick(KINDS)); if (rnd() < 0.5) o += line([[x + w * 0.7, top + 60], [x + w * 0.7, top + 110], [x + w * 0.5, top + 130], [x + w * 0.5, 1000]], '#B14FC0', 1, 0.45); x += w + between(-4, 30); }
  o += shape(1590, 610, 62, G('down', '#33187A', '#6A2A92'), 'mast') + shape(404, 640, 56, G('down', '#33187A', '#6A2A92'), 'mast');
  save('far', o);
}

begin(29);
{
  let o = '';
  const fills = [G('down', '#4B229C', ['#6B2B9E', 0.35], '#3A1874'), G('down', '#5A2CB0', ['#7E35A6', 0.35], '#3D1976'), G('right', '#30167A', '#6B2C9F'), G('right', '#7C3BC0', '#41208C')];
  const spots = [[216, 760, 96, 'flat'], [330, 742, 70, 'slope'], [430, 780, 92, 'step'], [520, 800, 74, 'chamfer'], [716, 742, 62, 'slopeL'], [778, 800, 84, 'step'], [1068, 770, 92, 'chamfer'], [1160, 720, 58, 'slope'], [1360, 770, 90, 'chamfer'], [1440, 730, 70, 'slopeL'], [1604, 760, 98, 'step'], [1800, 720, 86, 'chamfer'], [20, 780, 110, 'flat']];
  for (const [x, top, w, kind] of spots) {
    const f = pick(fills);
    o += shape(x, top, w, f, kind);
    o += rect(x + w - 7, top + 50, 7, 500, '#C24FBE', 0.28);
    if (rnd() < 0.6) o += across(x + 6, top + 74, w - 18, 330, 9, '#1D0F55', 0.5, 2.6);
    else { const m = x + w * between(0.3, 0.6); o += line([[m, top + 60], [m, top + 104], [m + 16, top + 120], [m + 16, 1000]], LIT, 1.1, 0.55); }
    o += lights(x + 8, top + 80, w - 16, 160, 2, 0.8);
  }
  save('mid', o);
}

/* ---------- 3: the towers that have a name, and the lit room ---------- */
/** Round, wound tower. t goes from the tip to the ground. */
function wound(cx, top, base, R) {
  const H = base - top;
  const r = (t) => R * Math.pow(Math.sin(Math.min(1, t * 0.86 + 0.012) * Math.PI * 0.64), 0.86) * (t > 0.72 ? 1 - (t - 0.72) * 0.36 : 1);
  const N = 56;
  const edge = (s) => Array.from({ length: N + 1 }, (_, i) => [cx + s * r(i / N), top + (H * i) / N]);
  const outline = [...edge(-1), ...edge(1).reverse()];
  const id = `w${Math.round(cx)}`;
  defs.push(`<clipPath id="${id}"><path d="M${outline.map((p) => p.map(n).join(' ')).join('L')}z"/></clipPath>`);
  let o = poly(outline, G('right', '#4527A8', ['#7A41DA', 0.3], ['#A646C9', 0.72], '#E05FBE'));
  let d = '';
  for (let y = top + 12; y < base; y += 9.5) { const k = r((y - top) / H); d += `M${n(cx - k)} ${n(y - 3)}Q${n(cx)} ${n(y + k * 0.09)} ${n(cx + k)} ${n(y - 3)}`; }
  o += many(d, '#2A1473', 1.2, 0.65);
  for (const start of [-3.5, -1.9, -0.3, 1.3]) {
    const a = [], b = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, th = start + (1 - t) * 3.4, wide = 0.42 + 0.1 * t;
      const s = (q) => Math.sin(Math.max(-Math.PI / 2, Math.min(Math.PI / 2, q)));
      a.push([cx + r(t) * s(th), top + H * t]);
      b.push([cx + r(t) * s(th + wide), top + H * t]);
    }
    o += poly([...a, ...b.reverse()], G('down', '#1A1262', ['#1C0F58', 0.6], '#3A1470'));
    o += line(a, '#F08BD2', 1.3, 0.7);
  }
  o += `<g clip-path="url(#${id})">${rect(cx - R, top + H * 0.45, R * 2, H * 0.55, G('down', ['#F060B4', 0, 0], ['#F2649E', 1, 0.55]))}</g>`;
  return o;
}
/** Tall sail: a narrow bright side and a broad striped one. */
function sail(x, top, base, w) {
  const h = base - top;
  const id = `s${Math.round(x)}`;
  const broad = `M${n(x + w * 0.3)} ${n(top + 14)}C${n(x + w * 0.92)} ${n(top + h * 0.12)} ${n(x + w * 0.84)} ${n(top + h * 0.5)} ${n(x + w * 1.04)} ${n(base)}H${n(x)}C${n(x + w * 0.3)} ${n(top + h * 0.6)} ${n(x + w * 0.42)} ${n(top + h * 0.3)} ${n(x + w * 0.3)} ${n(top + 14)}z`;
  defs.push(`<clipPath id="${id}"><path d="${broad}"/></clipPath>`);
  let o = `<path d="M${n(x + w * 0.12)} ${n(top)}L${n(x + w * 0.3)} ${n(top + 14)}C${n(x + w * 0.46)} ${n(top + h * 0.3)} ${n(x + w * 0.4)} ${n(top + h * 0.6)} ${n(x + w * 0.1)} ${n(base)}H${n(x - w * 0.14)}C${n(x + w * 0.16)} ${n(top + h * 0.6)} ${n(x + w * 0.2)} ${n(top + h * 0.3)} ${n(x + w * 0.12)} ${n(top)}z" fill="${G('down', '#C45BE0', ['#E977D2', 0.4], '#F58AC2')}"/>`;
  o += `<path d="${broad}" fill="${G('down', '#5B35C8', ['#8A40D2', 0.38], ['#D552C4', 0.72], '#F27AB0')}"/>`;
  o += `<g clip-path="url(#${id})">${across(x - 10, top, w * 1.3, h, 9, '#2B1476', 0.62, 1.3)}${rect(x + w * 0.62, top, w * 0.6, h, G('right', ['#24116A', 0, 0], ['#24116A', 1, 0.75]))}</g>`;
  return o;
}

begin(47);
{
  let o = '';
  // The far left: a tall slab of bright ribs.
  o += block(-20, 520, 116, { d: 56, r: 14, front: G('down', '#A772F2', ['#7440CF', 0.4], '#2A1570'), side: G('down', '#3D3BC2', ['#5F3CC6', 0.5], '#21135E'), roof: '#C79BFF' });
  o += upright(-14, 532, 104, 560, 11, '#2A1470', 0.7, 5);
  o += upright(100, 532, 50, 560, 9, '#1B1058', 0.45, 3.4);
  o += block(250, 700, 118, { d: 44, r: 12, front: G('right', '#2F1878', '#7436B4'), side: G('down', '#D4599A', '#5B2488'), roof: '#8A4BD6' }) + across(254, 716, 110, 360, 10, '#170C4A', 0.55, 3) + lights(262, 730, 90, 160, 4);
  o += wound(612, 474, 1090, 88);
  // Stepped, on the right.
  const step = G('right', '#4A25A2', ['#7A35B4', 0.5], '#40198A');
  o += poly([[1402, 690], [1510, 566], [1590, 566], [1590, 1090], [1402, 1090]], step) + poly([[1402, 690], [1510, 566], [1590, 566], [1492, 690]], G('up', '#B04CC8', '#F58CC4'));
  o += poly([[1376, 790], [1404, 746], [1620, 746], [1640, 790], [1640, 1090], [1376, 1090]], G('right', '#5A2CB2', ['#7A36B6', 0.4], '#35167C')) + poly([[1376, 790], [1404, 746], [1470, 746], [1444, 790]], '#EF86C4');
  o += across(1406, 700, 182, 44, 7.5, '#1F0F5A', 0.6, 1.6) + across(1378, 798, 260, 290, 7.500, '#1F0F5A', 0.55, 1.6);
  o += line([[1470, 800], [1470, 850], [1490, 870], [1490, 1000]], LIT, 1.2, 0.7) + lights(1410, 640, 160, 330, 8);
  o += sail(1222, 446, 1090, 132);
  // Flared, far right.
  o += `<path d="M1716 590h52c4 160 26 300 74 500h-196c46-190 66-340 70-500z" fill="${G('right', '#5B2CB8', ['#8E44CC', 0.5], '#C553C2')}"/><path d="M1716 590h16c0 170-14 330-40 500h-46c46-190 66-340 70-500z" fill="#160D4E"/><path d="M1738 590c0 170-12 330-34 500" stroke="${LIT}" stroke-width="1.3" fill="none" opacity=".7"/>`;
  o += block(1846, 660, 100, { d: -26, r: 10, front: G('down', '#8A3FC8', ['#D0508E', 0.5], '#F27A5E'), side: '#C983F2', roof: '#D79BFF' });
  for (let y = 684; y < 1080; y += 26) for (let x = 1856; x < 1920; x += 17) o += rect(x, y, 10, 16, rnd() < 0.24 ? '#FFB0A6' : '#1D0E55');

  save('towers', o);
}

/* ---------- the tower with the room, a sheet of its own because the camera goes right up to it ---------- */
begin(53);
{
  // The room itself is empty here: the page draws it.
  let o = '';
  const [X, W, T] = [838, 244, 648];
  o += poly([[X + W, T + 14], [X + W + 34, T], [X + W + 34, 1090], [X + W, 1090]], G('down', '#22126A', '#120A40'));
  o += poly([[X + 22, T], [X + W - 8, T], [X + W, T + 14], [X + W, 1090], [X, 1090], [X, T + 22]], G('diag', '#8B4FE4', ['#5B2DB8', 0.35], '#2A1470'));
  o += poly([[X + 22, T], [X + W - 8, T], [X + W + 34, T - 10], [X + 66, T - 10]], '#B982F5');
  o += rect(X + 74, T - 44, 96, 35, G('right', '#6A38C6', '#3A1C8A')) + rect(X + 74, T - 46, 96, 3, '#D79BFF') + rect(X + 120, T - 108, 3.4, 62, '#8A56DC') + `<circle cx="${X + 121.700}" cy="${T - 109}" r="3.4" fill="#FF8FA8"/>`;
  o += across(X + 6, T + 24, W - 12, 26, 6.5, '#1D0F58', 0.55, 1.8);
  o += rect(X + 26, T + 56, W - 52, 118, '#120A40') + `<rect x="${X + 26}" y="${T + 56}" width="${W - 52}" height="118" fill="none" stroke="#FFB3C4" stroke-width="2.4"/>`;
  for (let i = 0; i < 4; i++) { const y = T + 194 + i * 40; o += rect(X + 26, y, W - 52, 24, '#160C4A') + upright(X + 26, y, W - 52, 24, 24, '#7B45D0', 0.6, 2); if (i % 2) o += rect(X + 52 + i * 26, y + 1.5, 46, 21, '#FF9FB0', 0.85); }
  o += line([[X + 12, T + 60], [X + 12, T + 190], [X + 6, T + 200]], LIT, 1.2, 0.8);
  save('home', `<g transform="translate(-820 -520)">${o}</g>`, 320, 560);
}

/* ---------- 4: blocks in front of them ---------- */
begin(83);
{
  let o = '';
  const slats = (x, y, w, rows) => { let q = ''; for (let i = 0; i < rows; i++) q += rect(x, y + i * 19, w, 9.5, G('right', '#B45BE6', '#5B2CB4')); return q; };
  o += block(96, 830, 230, { d: 60, r: 18, front: G('down', '#3E239E', '#1A0F55'), side: G('down', '#8A4AD8', '#35187C'), roof: '#6C3CCB' });
  o += line([[96, 880], [220, 880], [236, 896], [326, 896]], LIT, 1.2, 0.7) + lights(116, 910, 180, 90, 4);
  o += block(420, 850, 96, { d: -34, r: 14, front: G('right', '#6A34C0', '#2E1674'), side: G('down', '#B765EC', '#4A2298'), roof: '#9358E2' }) + upright(430, 872, 80, 210, 13, '#190D50', 0.8, 6.5) + lights(424, 880, 80, 80, 3);
  o += block(700, 862, 96, { d: 30, r: 12, front: G('down', '#54279F', '#24105E'), side: G('down', '#A648B4', '#3A1670'), roof: '#8F4BD0' }) + slats(704, 880, 88, 7);
  o += block(1108, 846, 96, { d: -28, r: 12, front: G('right', '#3A1C8A', '#7B38B8'), side: G('down', '#C661DA', '#4A2094'), roof: '#8E50DC' }) + upright(1118, 868, 78, 220, 12, '#1A0D50', 0.75, 6);
  o += block(1290, 880, 150, { d: 46, r: 18, front: G('down', '#43239E', '#1C0F58'), side: G('down', '#D45CA8', '#4A1C78'), roof: '#7C46D2' }) + rect(1304, 908, 122, 5, '#FFA5A0') + rect(1304, 926, 122, 5, '#E77BC0', 0.8) + lights(1304, 950, 120, 60, 3);
  o += block(1560, 838, 190, { d: -56, r: 18, front: G('right', '#4A25A6', '#8A3EBE'), side: G('down', '#E47AC4', '#5A2392'), roof: '#A35CE8' }) + across(1564, 852, 184, 230, 10, '#1D0F58', 0.6, 3.4) + lights(1580, 870, 150, 120, 5);
  o += block(1800, 870, 150, { d: -40, r: 14, front: G('down', '#2C35A8', '#19115C'), side: '#7A4FE0', roof: '#6A5AE8' }) + across(1804, 884, 130, 200, 7, '#120B48', 0.6, 1.8);
  save('near', o);
}

/* ---------- 3 and 4 again for a phone held upright: the same houses, taller and closer to the room ---------- */
begin(61);
{
  let o = block(430, 560, 112, { d: 44, r: 14, front: G('down', '#A772F2', ['#7440CF', 0.4], '#2A1570'), side: G('down', '#3D3BC2', ['#5F3CC6', 0.5], '#21135E'), roof: '#C79BFF' }) + upright(436, 574, 100, 520, 11, '#2A1470', 0.7, 5);
  o += block(1352, 500, 130, { d: -34, r: 12, front: G('down', '#8A3FC8', ['#D0508E', 0.5], '#F27A5E'), side: '#C983F2', roof: '#D79BFF' });
  for (let y = 526; y < 1080; y += 26) for (let x = 1364; x < 1474; x += 17) o += rect(x, y, 10, 16, rnd() < 0.24 ? '#FFB0A6' : '#1D0E55');
  o += block(770, 560, 76, { d: -22, r: 10, front: G('right', '#3A1D92', '#6E34BC'), side: G('down', '#D868C4', '#5B2488'), roof: '#A35CE8' }) + across(774, 578, 68, 500, 10, '#170C4A', 0.55, 3) + lights(780, 600, 60, 200, 4);
  o += block(1108, 470, 74, { d: 26, r: 12, front: G('right', '#4A25A6', '#8A3EBE'), side: G('down', '#3A1E94', '#1A0D52'), roof: '#A35CE8' }) + upright(1114, 490, 62, 590, 12, '#1A0D50', 0.7, 6) + lights(1114, 500, 60, 120, 3);
  o += wound(674, 318, 1090, 92) + sail(1204, 262, 1090, 128);
  save('towers-tall', o);
}
begin(97);
{
  let o = block(456, 800, 118, { d: 40, r: 14, front: G('down', '#3E239E', '#1A0F55'), side: G('down', '#8A4AD8', '#35187C'), roof: '#6C3CCB' }) + lights(466, 830, 90, 140, 4);
  o += block(570, 846, 112, { d: 36, r: 16, front: G('right', '#6A34C0', '#2E1674'), side: G('down', '#D45CA8', '#4A1C78'), roof: '#9358E2' }) + upright(580, 868, 94, 220, 13, '#190D50', 0.8, 6.5) + lights(576, 880, 90, 80, 3);
  o += block(738, 872, 86, { d: 26, r: 12, front: G('down', '#54279F', '#24105E'), side: G('down', '#A648B4', '#3A1670'), roof: '#8F4BD0' });
  for (let i = 0; i < 6; i++) o += rect(742, 890 + i * 19, 78, 9.5, G('right', '#B45BE6', '#5B2CB4'));
  o += block(1126, 852, 100, { d: -26, r: 12, front: G('right', '#3A1C8A', '#7B38B8'), side: G('down', '#C661DA', '#4A2094'), roof: '#8E50DC' }) + upright(1136, 874, 82, 220, 12, '#1A0D50', 0.75, 6);
  o += block(1262, 820, 128, { d: 38, r: 16, front: G('down', '#43239E', '#1C0F58'), side: G('down', '#D45CA8', '#4A1C78'), roof: '#7C46D2' }) + rect(1274, 850, 104, 5, '#FFA5A0') + rect(1274, 868, 104, 5, '#E77BC0', 0.8) + lights(1274, 890, 100, 120, 4);
  save('near-tall', o);
}

/* ---------- 5: the roofs at our feet ---------- */
begin(131);
{
  let o = '';
  // Left: a broad roof with a chamfer, bright on its right side.
  o += poly([[-20, 936], [330, 936], [330, 1090], [-20, 1090]], G('down', '#2C1880', '#130A42')) + poly([[330, 936], [420, 982], [420, 1090], [330, 1090]], G('right', '#7A41D8', '#F07CC0'));
  o += poly([[-20, 936], [330, 936], [420, 982], [430, 972], [352, 908], [-20, 908]], G('right', '#4A2BB0', '#A266EC')) + upright(70, 968, 230, 130, 15, '#0D0736', 0.85, 8);
  o += rect(-20, 868, 250, 42, G('down', '#4A2AB4', '#24137A')) + poly([[230, 868], [282, 868], [282, 910], [230, 910]], '#8E5CE6') + rect(-20, 865, 302, 3.4, '#B98AF8') + line([[20, 890], [120, 890], [134, 876], [180, 876]], LIT, 1.2, 0.7);
  for (const y of [1000, 1026, 1052]) o += poly([[338, y], [412, y - 34 + 34 * 1.1], [412, y + 9], [338, y + 6]], '#FFB1B4', ' opacity=".9"');
  // Middle: low, so that the room above stays free.
  o += poly([[470, 1000], [630, 1000], [690, 960], [540, 960]], '#6A3AC4') + poly([[500, 994], [622, 994], [664, 967], [552, 967]], '#1A0E52') + rect(470, 1000, 160, 90, G('down', '#8C3CB0', '#3A1670')) + poly([[630, 1000], [690, 960], [690, 1090], [630, 1090]], G('down', '#3A1E94', '#1A0D52')) + line([[470, 1000], [630, 1000], [690, 960]], LIT, 1.500, 0.85) + upright(478, 1014, 146, 80, 9, '#2A1060', 0.6, 3.6);
  o += poly([[740, 1030], [790, 984], [960, 984], [960, 1090], [740, 1090]], G('right', '#54299F', '#2A1476')) + poly([[790, 984], [812, 966], [978, 966], [960, 984]], '#7D49D8') + poly([[740, 1030], [790, 984], [838, 984], [800, 1030]], '#DB74D2') + rect(850, 1006, 8, 34, '#FF9FB4') + rect(872, 1004, 8, 12, '#FF9FB4');
  o += poly([[960, 984], [978, 966], [1130, 966], [1130, 1090], [960, 1090]], G('down', '#2A2BA0', '#170E58')) + upright(978, 1000, 140, 90, 24, '#0D0838', 0.9, 11) + line([[978, 966], [1130, 966]], LIT, 1.4, 0.8);
  // A round one.
  o += `<path d="M1160 1012v80h112v-80z" fill="${G('right', '#C15FD8', ['#7A3CC8', 0.35], '#2A1470')}"/><ellipse cx="1216" cy="1012" rx="62" ry="17" fill="#5A2CB2"/><ellipse cx="1216" cy="1008" rx="62" ry="17" fill="#8E4FDC"/><path d="M1186 992v14a30 8 0 0 0 60 0v-14z" fill="#A24CC4"/><ellipse cx="1216" cy="992" rx="30" ry="8.500" fill="#CE7AEA"/><ellipse cx="1216" cy="992" rx="15" ry="4" fill="#4A2098"/>`;
  o += block(1300, 1030, 150, { d: 40, r: 26, front: G('down', '#2830A4', '#140B4A'), side: '#1A0F58', roof: '#3E46C8' }) + lights(1310, 1046, 130, 30, 4);
  // Right: the big one, lit from the left.
  o += poly([[1480, 1000], [1560, 916], [1650, 916], [1560, 1000]], '#C78BFA') + poly([[1480, 1000], [1560, 1000], [1560, 1090], [1480, 1090]], G('diag', '#A868F0', '#F07CC8')) + poly([[1560, 1000], [1650, 916], [1840, 916], [1870, 960], [1870, 1000]], G('right', '#8246DC', '#4A249E')) + rect(1560, 1000, 310, 90, G('down', '#4A1E86', '#1D0E54')) + upright(1580, 1014, 280, 80, 15, '#0F0738', 0.7, 7);
  o += rect(1556, 850, 250, 68, G('right', '#8E58E8', ['#5A2CB4', 0.3], '#33187E')) + rect(1556, 846, 250, 4, '#D3A6FF') + line([[1640, 850], [1654, 870], [1806, 870]], LIT, 1.2, 0.75);
  o += block(1862, 930, 90, { d: -34, r: 10, front: G('down', '#2B4AB4', '#19155E'), side: '#8E62EE', roof: '#A98BFF' }) + across(1864, 942, 80, 150, 7, '#120B48', 0.55, 1.8);
  o += poly([[1494, 1030], [1544, 1052], [1544, 1062], [1494, 1040]], '#FFC4CE');
  save('fore', o);
}

/* ---------- the sky's long clouds ---------- */
begin(7);
{
  const cloud = (x, y, w, h, f, o) => `<path d="M${x} ${y}q${n(w * 0.25)} ${-h} ${n(w * 0.52)} ${n(-h * 0.3)}t${n(w * 0.48)} ${n(h * 0.55)}q${n(-w * 0.3)} ${n(h * 0.5)} ${n(-w * 0.55)} ${n(h * 0.32)}t${n(-w * 0.45)} ${n(h * 0.1)}z" fill="${f}" opacity="${o}"/>`;
  save('clouds', cloud(-60, 566, 520, 34, G('right', '#6A35D8', '#3B1F9A'), 0.9) + cloud(-60, 574, 380, 18, G('right', ['#F0507E', 0, 0.9], ['#F0507E', 1, 0]), 0.8) + cloud(1340, 590, 640, 40, G('right', '#331B92', '#6A35D8'), 0.9) + cloud(1600, 596, 360, 18, G('right', ['#F0507E', 0, 0], ['#F0507E', 1, 0.9]), 0.8) + cloud(120, 668, 760, 34, '#7A2F9C', 0.5) + cloud(1000, 690, 800, 30, '#A03AA2', 0.35));
}

/* ---------- the panel: three people behind a table, lit from the window on their left ---------- */
const P = (d, fill, more = '') => `<path d="${d}" fill="${fill}"${more}/>`;
const SKIN = ['right', '#F6A39A', ['#C96A92', 0.5], '#7A3A86'];
const NECK = ['down', '#7A3A7E', '#A2527F'];
const rim = (d, w = 3) => `<path d="${d}" fill="none" stroke="#FFB7C9" stroke-width="${w}" stroke-linecap="round" opacity=".9"/>`;
const face = P('M112 96c0-34 16-52 40-52s40 18 40 52c0 34-18 62-40 62s-40-28-40-62z', 'SKIN') + P('M150 92c-3 12-8 20-8 25 2 4 8 4 12 3z', '#8E4585', ' opacity=".55"') + P('M126 88q8-5 17-1M161 87q9-4 17 1', 'none', ' stroke="#4A1D63" stroke-width="3.4" stroke-linecap="round"') + P('M130 98q6-4 12 0q-6 3.500-12 0zM163 98q6-4 12 0q-6 3.500-12 0z', '#35124F') + P('M138 131q14 7 27 0q-6 9-14 9t-13-9z', '#8A2F6B');
const withSkin = (s) => s.replaceAll('"SKIN"', `"${G(...SKIN)}"`);

begin(3); // The manager: a bob and a jacket.
save('manager', withSkin(
  P('M96 170c-14-60-16-150 56-150s70 90 56 150c-20 12-92 12-112 0z', G('right', '#5B2B9A', '#1B0D4E')) +
  P('M134 140h36v44l-18 24-18-24z', G(...NECK)) +
  P('M20 340c2-92 22-126 60-138l54-20 18 22 18-22 54 20c38 12 58 46 60 138z', G('right', '#9A5BF0', ['#5A2CB6', 0.35], '#22115E')) +
  P('M134 180l18 26 18-26 8 6-26 92-26-92z', '#F3D3EE') + P('M132 180l-22 14 8 34-10 6 44 88 0-44zM172 180l22 14-8 34 10 6-44 88 0-44z', G('right', '#7A41D4', '#2E1674')) +
  face + P('M108 104c-6-46 10-72 46-72 32 0 46 26 42 70-10-12-18-34-22-44-14 14-46 18-56 18-4 8-6 18-10 28z', G('right', '#6C38B0', '#22105A')) + rim('M97 160c-12-60-8-134 46-139') + rim('M22 330c4-80 24-116 58-127l40-15')), 304, 340);

begin(5); // The technical lead: a beard, glasses and a high collar.
save('lead', withSkin(
  P('M130 138h44v50l-22 14-22-14z', G(...NECK)) +
  P('M14 340c2-96 24-132 64-144l50-16h48l50 16c40 12 62 48 64 144z', G('right', '#F07FBE', ['#A03CA8', 0.3], '#3A1670')) +
  P('M124 172q28 16 56 0l6 22q-34 20-68 0z', G('right', '#F59BC8', '#5B2288')) + many('M60 230v110M244 230v110M152 206v134', '#2E1260', 2, 0.5) +
  face + P('M111 98c0 42 18 70 41 70s41-28 41-70c-6 14-10 22-16 24-10-6-40-6-50 0-6-2-10-10-16-24z', G('right', '#5A2A86', '#1E0D50')) + P('M139 133q13 5 26 0q-5 7-13 7t-13-7z', '#D26A92') +
  P('M108 92c-6-40 12-64 46-64 32 0 46 22 42 62-6-8-8-20-12-28-20 2-44-2-58-8-8 8-14 22-18 38z', G('right', '#5A2A86', '#1A0B48')) +
  `<g fill="#1A0B48" fill-opacity=".28" stroke="#FFC3D3" stroke-width="2.6"><rect x="120" y="86" width="28" height="21" rx="7"/><rect x="157" y="86" width="28" height="21" rx="7"/><path d="M148 94h9" fill="none"/></g>` + rim('M106 86c-4-36 12-58 44-59') + rim('M16 330c4-84 26-122 62-133l38-12')), 304, 340);

begin(9); // The HR officer: a bun, a kurta with a scarf.
save('officer', withSkin(
  `<circle cx="160" cy="25" r="22" fill="${G('right', '#5A2A9A', '#1B0D4E')}"/>` +
  P('M134 138h36v46l-18 20-18-20z', G(...NECK)) +
  P('M26 340c2-90 22-122 58-134l50-22q18 16 36 0l50 22c36 12 56 44 58 134z', G('right', '#6E7CF6', ['#4338B8', 0.35], '#1C1160')) +
  P('M92 200l42-16 14 60-22 96H74z', G('down', '#F7A6B8', '#B9489C')) + P('M212 200l-42-16-6 30 20 126h40z', G('down', '#C95C9E', '#5E2288')) + many('M100 214l-12 126M116 206l-10 134', '#7A2580', 1.8, 0.5) +
  face + P('M110 100c-8-44 10-70 44-70 32 0 46 24 40 70-4-22-16-40-40-52-22 8-38 26-44 52z', G('right', '#5A2A9A', '#1B0D4E')) + `<circle cx="152" cy="80" r="2.6" fill="#8A1F5C"/><circle cx="112" cy="122" r="4" fill="#FFD9A8"/><circle cx="192" cy="122" r="4" fill="#C98A8A"/>` + rim('M108 92c-4-34 10-60 42-62') + rim('M28 330c4-80 24-112 56-123l38-17')), 304, 340);

/* ---------- the street: one house for each kind of interview, 180 by 400, their lights still off ---------- */
const DARK = () => G('right', '#3B1F92', '#1F1060');
const DARKER = () => G('down', '#2B1676', '#140A44');
const EDGE = () => G('right', '#8B55E0', '#4A249E');
const panes = (x, y, w, h, cols, rows, fill = '#120A3E') => { let o = ''; const cw = w / cols, rh = h / rows; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) o += rect(x + c * cw + cw * 0.18, y + r * rh + rh * 0.2, cw * 0.64, rh * 0.6, fill); return o; };
const house = (name, draw) => { begin(17); save(`street-${name}`, draw(), 180, 400); };
const top = (x, y, w, h = 5) => rect(x, y, w, h, EDGE());

house('campus', () => rect(6, 270, 168, 130, DARK()) + top(6, 266, 168) + panes(14, 284, 152, 100, 7, 3) + rect(64, 150, 52, 250, DARKER()) + rect(64, 150, 9, 250, '#7A46D4', 0.7) + top(58, 146, 64) + P('M62 146q28-58 56 0z', EDGE()) + rect(88, 84, 4, 36, '#8B55E0') + '<circle cx="90" cy="186" r="17" fill="#120A3E" stroke="#A56BEE" stroke-width="3"/><path d="M90 175v11l8 5" stroke="#D9A6F4" stroke-width="2.4" fill="none"/>' + P('M78 400v-46a12 12 0 0 1 24 0v46z', '#120A3E'));
house('software', () => rect(20, 90, 84, 310, DARK()) + rect(104, 170, 60, 230, DARKER()) + top(20, 86, 84) + top(104, 166, 60) + across(26, 104, 72, 280, 12, '#120A3E', 0.9, 6) + line([[116, 188], [116, 240], [134, 258], [134, 384]], LIT, 1.6, 0.6) + line([[150, 188], [150, 300], [142, 308], [142, 384]], LIT, 1.6, 0.4) + rect(20, 90, 6, 310, '#8B55E0', 0.8) + '<path d="M44 66l-12 11 12 11M80 66l12 11-12 11M68 60l-12 34" transform="translate(0 -14)" fill="none" stroke="#A56BEE" stroke-width="4"/>');
house('engineering', () => rect(6, 250, 168, 150, DARK()) + P('M6 250v-44l42 44v-44l42 44v-44l42 44v-44l42 44z', EDGE()) + P('M26 206l5-126h20l5 126z', DARKER()) + rect(29, 98, 24, 8, '#C25AB8') + P('M70 206l4-90h16l4 90z', DARKER()) + rect(72, 132, 20, 7, '#C25AB8') + panes(14, 268, 152, 40, 8, 1) + rect(66, 330, 52, 70, '#120A3E') + across(66, 336, 52, 60, 10, '#5A32B0', 0.7, 1.6));
house('hr', () => P('M30 400V150q0-60 60-60t60 60v250z', DARK()) + P('M30 400V150q0-60 60-60-34 18-34 70v240z', G('down', '#9A62EE', '#4A249E')) + across(56, 160, 92, 230, 20, '#120A3E', 0.95, 10) + rect(12, 330, 156, 70, DARKER()) + top(12, 326, 156) + panes(20, 340, 140, 40, 6, 1));
house('data', () => [[8, 300], [42, 240], [76, 190], [110, 130], [144, 70]].map(([x, y], i) => rect(x, y, 32, 400 - y, i % 2 ? DARKER() : DARK()) + top(x, y - 4, 32) + across(x + 5, y + 14, 22, 380 - y, 15, '#120A3E', 0.9, 7)).join('') + line([[20, 270], [56, 212], [92, 160], [126, 100], [160, 44]], LIT, 2.2, 0.7) + '<circle cx="160" cy="44" r="5" fill="#F28BD0"/>');
house('banking', () => rect(46, 90, 88, 160, DARKER()) + top(46, 86, 88) + panes(52, 98, 76, 120, 5, 5) + P('M4 240l86-46 86 46z', EDGE()) + rect(4, 240, 172, 14, '#4A249E') + rect(12, 254, 156, 132, '#160C4A') + [18, 48, 78, 108, 138].map((x) => rect(x, 254, 20, 132, G('right', '#7A46D4', '#2B1676'))).join('') + rect(0, 386, 180, 14, '#5A2CB6') + '<circle cx="90" cy="222" r="9" fill="#1F1060"/>');
house('sales', () => rect(34, 160, 100, 240, DARK()) + rect(134, 172, 26, 228, DARKER()) + top(34, 156, 100) + panes(40, 172, 88, 210, 4, 8) + rect(82, 60, 4, 100, '#8B55E0') + P('M70 156l14-60 14 60', 'none', ' stroke="#6A3AC4" stroke-width="3"') + P('M104 124a32 32 0 0 1-44-44z', EDGE()) + '<path d="M82 102l18-20" stroke="#F28BD0" stroke-width="2.4"/><circle cx="101" cy="80" r="4" fill="#F28BD0"/><path d="M112 58a22 22 0 0 1 10 22M118 44a36 36 0 0 1 18 38" fill="none" stroke="#C25AB8" stroke-width="2.4"/>');
house('mba', () => P('M44 400L70 60l46 40 24 300z', DARK()) + P('M44 400L70 60l10 8-6 332z', G('down', '#C27AF0', '#5A2CB6')) + `<clipPath id="m"><path d="M80 68l36 32 24 300H74z"/></clipPath><g clip-path="url(#m)">${across(70, 100, 80, 300, 13, '#120A3E', 0.85, 6)}</g>` + rect(14, 356, 152, 44, DARKER()) + top(14, 352, 152));

/* ---------- the merchant navy tower: a ship's bridge on top and one floor for each week ---------- */
const FLOOR = 118, ROOF = 190, WEEKS = 13, TW = 480, TH = ROOF + WEEKS * FLOOR + 10;
begin(23);
{
  let o = rect(30, ROOF, 370, TH - ROOF, G('right', '#7F48DC', ['#5229AE', 0.3], '#2C1577')) + poly([[400, ROOF], [450, ROOF - 14], [450, TH], [400, TH]], G('down', '#24136E', '#140A44'));
  // The bridge: wings, a raked front, the mast with its radar.
  o += rect(212, 14, 5, 92, '#9A66EA') + rect(176, 34, 78, 6, '#D79BFF') + rect(190, 58, 50, 4, '#9A66EA') + '<circle cx="214.500" cy="11" r="5" fill="#FF8FA8"/>';
  o += poly([[90, 100], [340, 100], [366, 148], [64, 148]], G('right', '#A06CF0', '#4A249E')) + poly([[98, 108], [332, 108], [346, 134], [84, 134]], '#120A3E') + rect(6, 148, 440, 12, G('right', '#D9A6FF', '#7A46D4')) + rect(50, 160, 330, 30, G('right', '#5A2CB6', '#24126A')) + poly([[30, ROOF], [400, ROOF], [450, ROOF - 14], [80, ROOF - 14]], '#B982F5') + rect(50, 160, 330, 17, G('right', '#5A2CB6', '#24126A'));
  for (let i = 0; i < WEEKS; i++) {
    const y = ROOF + i * FLOOR;
    o += rect(22, y, 386, 9, G('right', '#C08CFA', '#6A3AC8')) + rect(22, y + 9, 386, 4, '#1D0F55', 0.6) + rect(50, y + 32, 330, 58, '#150B45') + upright(50, y + 32, 330, 58, 55, '#5C32B4', 1, 4) + line([[38, y + 24], [38, y + 78], [44, y + 86]], LIT, 1.4, 0.55);
    for (const k of [0, 1]) o += poly([[410 + k * 20, y + 34 - k * 4], [422 + k * 20, y + 31 - k * 4], [422 + k * 20, y + 88 - k * 4], [410 + k * 20, y + 91 - k * 4]], '#0F0738');
  }
  save('tower', o, TW, TH);
}
begin(31);
{
  let o = poly([[98, 108], [332, 108], [346, 134], [84, 134]], G('right', '#FFD0B8', '#F58AC0'));
  for (let i = 0; i < WEEKS; i++) {
    const y = ROOF + i * FLOOR;
    o += rect(50, y + 32, 330, 58, G('down', '#FFC9B4', ['#FF9FB0', 0.55], '#E06CBC'));
    // Somebody is in: heads and shoulders at a window or two.
    for (const c of [Math.floor(rnd() * 3), 3 + Math.floor(rnd() * 3)]) { const x = 77 + c * 55; o += P(`M${x - 19} ${y + 90}q2-20 19-20t19 20z`, '#5A1F7E') + `<circle cx="${x}" cy="${y + 59}" r="9" fill="#5A1F7E"/>`; }
    o += upright(50, y + 32, 330, 58, 55, '#8A3FA8', 1, 4) + rect(50, y + 90, 330, 5, '#FFD9CC', 0.8);
    for (const k of [0, 1]) o += poly([[410 + k * 20, y + 34 - k * 4], [422 + k * 20, y + 31 - k * 4], [422 + k * 20, y + 88 - k * 4], [410 + k * 20, y + 91 - k * 4]], '#D65AA8');
  }
  save('tower-lit', o, TW, TH);
}
