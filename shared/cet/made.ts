/**
 * Questions with numbers in them. Each family is one kind of question, and code
 * makes several of it with other figures, works out the answer, and builds the
 * wrong ones from the mistakes that students make. So a mock can be taken
 * again without the same figures, and an answer cannot be mistyped.
 */

export interface Made {
  text: string;
  right: string;
  wrong: [string, string, string];
  solution: string;
}
export interface Family {
  /** Unique in its topic. Two of one family never stand in the same test. */
  name: string;
  topic: string;
  level: 1 | 2 | 3;
  count: number;
  make: (i: number) => Made;
}

/** A number the way it is printed: no long tails, and a proper minus. */
export const num = (v: number, digits = 2): string => {
  const r = Number(v.toFixed(digits));
  return (Object.is(r, -0) ? 0 : r).toLocaleString('en-IN', { maximumFractionDigits: digits }).replace('-', '−');
};
const UP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const up = (n: number): string => String(n).replace(/\d/g, (d) => UP[Number(d)]!).replace('-', '⁻');

/** The right answer and three wrong ones that differ from it and from each other. */
function q(text: string, right: number, traps: number[], solution: string, unit = '', digits = 2): Made {
  const show = (v: number) => `${num(v, digits)}${unit}`;
  const seen = new Set([show(right)]);
  const wrong: string[] = [];
  for (const v of [...traps, right * 2, right / 2, right + 1, right * 1.5, right + 2, right * 3, right + 5]) {
    if (wrong.length === 3) break;
    const s = show(v);
    if (!Number.isFinite(v) || seen.has(s) || (right > 0 && v <= 0)) continue;
    seen.add(s);
    wrong.push(s);
  }
  return { text, right: show(right), wrong: wrong as Made['wrong'], solution };
}
const w = (text: string, right: string, wrong: [string, string, string], solution: string): Made => ({ text, right, wrong, solution });
function wUnique(text: string, right: string, candidates: string[], solution: string): Made {
  const seen = new Set([right.trim().toLowerCase()]);
  const wrong: string[] = [];
  for (const c of candidates) {
    if (wrong.length === 3) break;
    const k = c.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    wrong.push(c);
  }
  return { text, right, wrong: wrong as Made['wrong'], solution };
}
const f = (topic: string, name: string, level: 1 | 2 | 3, count: number, make: (i: number) => Made): Family => ({ topic, name, level, count, make });
const at = <T>(list: readonly T[], i: number): T => list[i % list.length]!;
const fact = (n: number): number => (n < 2 ? 1 : n * fact(n - 1));
const choose = (n: number, r: number): number => Math.round(fact(n) / (fact(r) * fact(n - r)));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const frac = (a: number, b: number): string => {
  const g = gcd(a, b);
  return b / g === 1 ? num(a / g) : `${num(a / g)}/${num(b / g)}`;
};

const PHYSICS: Family[] = [
  f('physics.units', 'error-cube', 2, 6, (i) => { const e = i + 1; return q(`The side of a cube is measured with an error of ${e}%. The error in its volume is about`, 3 * e, [e, 2 * e, e ** 3], `V = a³, so the percentage error is 3 × ${e}%.`, '%'); }),
  f('physics.units', 'knots', 1, 6, (i) => { const k = at([10, 15, 20, 25, 30, 40], i); return q(`A ship makes ${k} knots. In kilometres an hour this is about`, k * 1.852, [k / 1.852, k * 1.609, k * 3.6], `1 knot = 1.852 km/h, so ${k} × 1.852 = ${num(k * 1.852, 1)}.`, ' km/h', 1); }),
  f('physics.units', 'error-density', 2, 5, (i) => { const [m, l] = at([[2, 1], [3, 1], [1, 2], [4, 2], [2, 3]] as const, i); return q(`The mass of a cube is measured with an error of ${m}% and its side with an error of ${l}%. The greatest error in the density is`, m + 3 * l, [m + l, 3 * l - m, 3 * (m + l)], `ρ = m/a³. Errors add up: ${m} + 3 × ${l}.`, '%'); }),
  f('physics.motion', 'stop', 2, 6, (i) => { const u = at([10, 12, 15, 20, 24, 30], i); const a = at([2, 3, 5, 4, 6, 5], i); return q(`A car at ${u} m/s brakes with a steady deceleration of ${a} m/s². How far does it go before it stops?`, u * u / (2 * a), [u * u / a, u / a, u * a / 2], `v² = u² − 2as with v = 0: s = ${u}²/(2 × ${a}).`, ' m'); }),
  f('physics.motion', 'drop', 1, 6, (i) => { const t = i + 2; return q(`A stone is dropped from a cliff and reaches the water after ${t} s. How high is the cliff? Take g = 10 m/s².`, 5 * t * t, [10 * t, 10 * t * t, 5 * t], `h = ½gt² = 5 × ${t}².`, ' m'); }),
  f('physics.motion', 'range', 2, 5, (i) => { const u = at([10, 20, 30, 40, 50], i); return q(`A ball is thrown at ${u} m/s at 45°. How far does it go on level ground? Take g = 10 m/s².`, u * u / 10, [u * u / 20, u * u / 40, 2 * u], `R = u² sin 90°/g = ${u * u}/10.`, ' m'); }),
  f('physics.motion', 'height', 2, 5, (i) => { const u = at([10, 20, 30, 40, 50], i); return q(`A ball is thrown straight up at ${u} m/s. How high does it rise? Take g = 10 m/s².`, u * u / 20, [u * u / 10, u / 10, u * 5], `H = u²/2g = ${u * u}/20.`, ' m'); }),
  f('physics.motion', 'start', 1, 6, (i) => { const a = at([2, 3, 4, 1.5, 2.5, 5], i); const t = at([5, 4, 6, 8, 6, 3], i); return q(`A body starts from rest with an acceleration of ${num(a)} m/s². How far does it go in ${t} s?`, a * t * t / 2, [a * t, a * t * t, a * t / 2], `s = ½at² = ½ × ${num(a)} × ${t}².`, ' m'); }),
  f('physics.forces', 'net', 1, 6, (i) => { const m = at([2, 4, 5, 8, 10, 12], i); const F = at([30, 50, 60, 100, 90, 150], i); const r = at([10, 10, 20, 20, 30, 30], i); return q(`A force of ${F} N pulls a body of ${m} kg against a friction of ${r} N. Its acceleration is`, (F - r) / m, [F / m, (F + r) / m, r / m], `Net force ${F} − ${r} = ${F - r} N, divided by ${m} kg.`, ' m/s²'); }),
  f('physics.forces', 'lift', 2, 6, (i) => { const m = at([50, 60, 70, 40, 80, 65], i); const a = at([2, 1, 2, 3, 2, 2], i); const rise = i % 2 === 0; return q(`A person of ${m} kg stands in a lift that accelerates ${rise ? 'upwards' : 'downwards'} at ${a} m/s². What force does the floor give? Take g = 10 m/s².`, m * (10 + (rise ? a : -a)), [m * 10, m * (10 - (rise ? a : -a)), m * a], `N = m(g ${rise ? '+' : '−'} a) = ${m} × ${10 + (rise ? a : -a)}.`, ' N'); }),
  f('physics.forces', 'impulse', 2, 5, (i) => { const m = at([0.2, 0.15, 0.5, 0.4, 0.25], i); const v = at([20, 30, 12, 15, 24], i); const t = at([0.1, 0.05, 0.2, 0.1, 0.05], i); return q(`A ball of ${num(m)} kg at ${v} m/s is stopped in ${num(t)} s. The average force on it is`, m * v / t, [m * v, m * v * t, 2 * m * v / t], `F = change of momentum / time = ${num(m)} × ${v}/${num(t)}.`, ' N'); }),
  f('physics.forces', 'friction', 1, 5, (i) => { const m = at([10, 20, 5, 8, 25], i); const mu = at([0.3, 0.2, 0.4, 0.5, 0.4], i); return q(`A box of ${m} kg lies on level ground with a coefficient of friction of ${num(mu)}. What force just moves it? Take g = 10 m/s².`, mu * m * 10, [mu * m, m * 10, m * 10 / mu], `f = μmg = ${num(mu)} × ${m} × 10.`, ' N'); }),
  f('physics.energy', 'pump', 2, 6, (i) => { const m = at([600, 300, 1200, 900, 450, 1500], i); const h = at([10, 20, 15, 20, 12, 8], i); return q(`A pump lifts ${num(m)} kg of water through ${h} m every minute. Its useful power is (g = 10 m/s²)`, m * 10 * h / 60, [m * 10 * h, m * h / 60, m * 10 * h / 3600], `P = mgh/t = ${num(m)} × 10 × ${h}/60.`, ' W'); }),
  f('physics.energy', 'speed-from-height', 2, 5, (i) => { const h = at([5, 20, 45, 80, 1.8], i); return q(`A body falls freely from ${num(h)} m. Its speed at the ground is (g = 10 m/s²)`, Math.sqrt(20 * h), [20 * h, 10 * h, Math.sqrt(10 * h)], `mgh = ½mv², so v = √(2 × 10 × ${num(h)}).`, ' m/s', 1); }),
  f('physics.energy', 'kinetic', 1, 6, (i) => { const m = at([2, 4, 10, 6, 3, 8], i); const v = at([10, 5, 4, 3, 8, 6], i); return q(`The kinetic energy of a body of ${m} kg at ${v} m/s is`, m * v * v / 2, [m * v * v, m * v, m * v / 2], `½ × ${m} × ${v}².`, ' J'); }),
  f('physics.energy', 'stick', 2, 5, (i) => { const m = at([2, 3, 1, 4, 5], i); const M = at([3, 6, 4, 6, 15], i); const u = at([10, 12, 20, 15, 8], i); return q(`A body of ${m} kg at ${u} m/s hits a resting body of ${M} kg and sticks to it. Their speed together is`, m * u / (m + M), [m * u / M, u / 2, M * u / (m + M)], `Momentum stays: ${m} × ${u} = ${m + M} × v.`, ' m/s'); }),
  f('physics.rotation', 'torque', 1, 6, (i) => { const F = at([20, 50, 15, 40, 80, 30], i); const d = at([0.5, 0.4, 0.8, 0.25, 0.3, 1.2], i); return q(`A force of ${F} N acts at a right angle on a spanner ${num(d)} m from the nut. The torque is`, F * d, [F / d, F, F * d / 2], `τ = F × d = ${F} × ${num(d)}.`, ' N·m'); }),
  f('physics.rotation', 'disc', 2, 5, (i) => { const m = at([2, 4, 10, 8, 6], i); const r = at([0.5, 1, 0.2, 0.5, 2], i); return q(`The moment of inertia of a disc of ${m} kg and radius ${num(r)} m about its own axis is`, m * r * r / 2, [m * r * r, m * r * r / 4, m * r / 2], `½MR² = ½ × ${m} × ${num(r)}².`, ' kg·m²', 3); }),
  f('physics.rotation', 'seesaw', 1, 6, (i) => { const m = at([30, 40, 20, 50, 45, 60], i); const d = at([2, 1.5, 3, 1.2, 2, 1], i); const M = at([60, 30, 40, 40, 30, 40], i); return q(`A child of ${m} kg sits ${num(d)} m from the middle of a seesaw. How far from the middle must a person of ${M} kg sit on the other side to balance?`, m * d / M, [M * d / m, d, m / M], `${m} × ${num(d)} = ${M} × x.`, ' m'); }),
  f('physics.rotation', 'skater', 2, 5, (i) => { const I = at([4, 6, 5, 8, 3], i); const n = at([1, 2, 2, 1.5, 4], i); const J = at([2, 3, 2, 3, 1.5], i); return q(`A skater makes ${num(n)} ${n === 1 ? 'turn' : 'turns'} a second with a moment of inertia of ${I} kg·m². With the arms pulled in it is ${num(J)} kg·m². Now the turns a second are`, I * n / J, [J * n / I, n, I * n], `Iω stays: ${I} × ${num(n)} = ${num(J)} × n.`); }),
  f('physics.gravitation', 'height-g', 2, 4, (i) => { const k = i + 1; return w(`At a height of ${k === 1 ? 'one earth radius' : `${k} earth radii`} above the ground, the acceleration of gravity is`, `g/${(k + 1) ** 2}`, [`g/${k + 1}`, `g/${k * k + 1 === (k + 1) ** 2 ? 3 : k * k + (k === 1 ? 2 : 1)}`, `${k + 1}g`], `The distance from the centre is ${k + 1}R, so g is divided by ${k + 1}².`); }),
  f('physics.gravitation', 'other-planet', 2, 5, (i) => { const M = at([2, 4, 8, 3, 9], i); const R = at([2, 2, 2, 1, 3], i); return q(`A planet has ${M} times the mass of the earth and ${R === 1 ? 'the same radius' : `${R} times its radius`}. The weight of a body there, compared with the earth, is multiplied by`, M / (R * R), [M / R, M, R * R / M], `g = GM/R²: ${M}/${R}².`); }),
  f('physics.gravitation', 'force-distance', 1, 4, (i) => { const k = i + 2; return w(`The distance between two bodies becomes ${k} times as large. The gravitational force between them becomes`, `1/${k * k} of what it was`, [`1/${k} of what it was`, `${k} times as large`, `1/${2 * k + (k === 2 ? 1 : 0)} of what it was`], `F falls with the square of the distance: 1/${k}².`); }),
  f('physics.matter', 'depth', 1, 6, (i) => { const h = at([10, 20, 5, 30, 50, 15], i); return q(`The pressure of the water alone at a depth of ${h} m in fresh water is (density 1000 kg/m³, g = 10 m/s²)`, h / 10, [h, h / 100, h * 10], `hρg = ${h} × 1000 × 10 = ${num(h * 10000)} Pa, and 10⁵ Pa is 1 bar.`, ' bar'); }),
  f('physics.matter', 'jack', 2, 5, (i) => { const F = at([50, 100, 20, 80, 40], i); const a = at([2, 5, 1, 4, 2], i); const A = at([100, 200, 50, 120, 90], i); return q(`In a hydraulic jack, ${F} N acts on a piston of ${a} cm². The other piston has ${A} cm². What load can it lift?`, F * A / a, [F * a / A * 100, F * A, F * (A - a) / a], `The pressure is the same: ${F}/${a} = W/${A}.`, ' N'); }),
  f('physics.matter', 'float', 2, 5, (i) => { const d = at([900, 800, 600, 750, 920], i); return q(`A body with a density of ${d} kg/m³ floats in fresh water (1000 kg/m³). What part of its volume is under water?`, d / 10, [100 - d / 10, d / 20, 100000 / d], `The part under water is the ratio of the densities: ${d}/1000.`, '%', 1); }),
  f('physics.matter', 'pipe', 2, 5, (i) => { const v = at([2, 1.5, 3, 1, 0.5], i); const k = at([2, 3, 2, 4, 3], i); return q(`Water flows at ${num(v)} m/s in a pipe. The pipe narrows to ${k === 2 ? 'half' : k === 3 ? 'a third' : 'a quarter'} of its diameter. The speed there is`, v * k * k, [v * k, v / k, v / (k * k)], `Av stays the same and the area is ${k * k} times smaller.`, ' m/s'); }),
  f('physics.heat', 'mix', 2, 5, (i) => { const m = at([1, 2, 1, 3, 2], i); const M = at([1, 1, 3, 2, 3], i); const T = at([80, 90, 100, 60, 70], i); const t = at([20, 30, 20, 10, 20], i); return q(`${m} kg of water at ${T} °C is mixed with ${M} kg of water at ${t} °C. The final temperature is`, (m * T + M * t) / (m + M), [(T + t) / 2 + (m === M ? 10 : 0), (M * T + m * t) / (m + M), T - t], `(${m} × ${T} + ${M} × ${t})/${m + M}.`, ' °C', 1); }),
  f('physics.heat', 'carnot', 2, 6, (i) => { const h = at([500, 600, 400, 800, 1000, 450], i); const c = at([300, 300, 300, 400, 300, 300], i); return q(`An ideal engine works between ${num(h)} K and ${c} K. Its greatest efficiency is`, (1 - c / h) * 100, [c / h * 100, (h - c) / c * 100, (h - c) / 10], `1 − ${c}/${num(h)}.`, '%', 1); }),
  f('physics.heat', 'ice', 1, 5, (i) => { const m = at([2, 5, 0.5, 10, 3], i); return q(`How much heat melts ${num(m)} kg of ice at 0 °C? The latent heat is 336 kJ/kg.`, m * 336, [336 / m, m * 4.2, m * 2260], `Q = mL = ${num(m)} × 336.`, ' kJ'); }),
  f('physics.heat', 'gas-law', 2, 5, (i) => { const T = at([27, 27, 127, 27, 227], i); const k = at([2, 3, 2, 1.5, 1.2], i); const right = (T + 273) * k - 273; return q(`A gas at ${T} °C is heated at constant pressure until its volume is ${num(k)} times as large. Its temperature is now`, right, [T * k, (T + 273) * k, right - 100], `V/T stays: ${T + 273} K × ${num(k)} = ${num((T + 273) * k)} K.`, ' °C'); }),
  f('physics.shm', 'pendulum-length', 2, 4, (i) => { const k = at([4, 9, 16, 25], i); return q(`The length of a pendulum is made ${k} times as large. Its period becomes how many times as long?`, Math.sqrt(k), [k, k / 2, 1 / Math.sqrt(k)], `T grows with √l, and √${k} = ${Math.sqrt(k)}.`); }),
  f('physics.shm', 'max-speed', 2, 5, (i) => { const A = at([0.1, 0.2, 0.05, 0.5, 0.3], i); const W = at([20, 10, 40, 4, 5], i); return q(`A body swings with an amplitude of ${num(A)} m and an angular frequency of ${W} rad/s. Its greatest speed is`, A * W, [A * W * W, A / W, W / A], `v = ωA = ${W} × ${num(A)}.`, ' m/s'); }),
  f('physics.shm', 'max-acceleration', 2, 5, (i) => { const A = at([0.1, 0.2, 0.05, 0.5, 0.3], i); const W = at([20, 10, 40, 4, 5], i); return q(`x = ${num(A)} sin(${W}t), in metres. The greatest acceleration is`, A * W * W, [A * W, W * W, A * W / 2], `a = ω²A = ${W}² × ${num(A)}.`, ' m/s²'); }),
  f('physics.shm', 'frequency', 1, 5, (i) => { const n = at([20, 30, 15, 50, 12], i); const s = at([40, 20, 30, 25, 48], i); return q(`A pendulum makes ${n} full swings in ${s} s. Its period is`, s / n, [n / s, n * s / 10, s], `T = ${s}/${n}.`, ' s'); }),
  f('physics.waves', 'speed', 1, 6, (i) => { const F = at([170, 340, 680, 500, 1000, 200], i); return q(`Sound of ${num(F)} Hz travels at 340 m/s. Its wavelength is`, 340 / F, [F / 340, 340 * F / 1000, 340 / F * 2], `λ = v/f = 340/${num(F)}.`, ' m', 3); }),
  f('physics.waves', 'sounder', 2, 6, (i) => { const t = at([0.2, 0.4, 0.1, 0.6, 1, 0.3], i); return q(`An echo sounder hears its echo from the sea bed after ${num(t)} s. Sound in sea water travels at 1500 m/s. The depth is`, 750 * t, [1500 * t, 3000 * t, 750 * t / 2], `There and back: 1500 × ${num(t)}/2.`, ' m'); }),
  f('physics.waves', 'beats', 1, 5, (i) => { const a = at([256, 440, 512, 320, 384], i); const d = at([4, 5, 3, 6, 2], i); return q(`Two tuning forks of ${a} Hz and ${a + d} Hz sound together. The beats heard each second are`, d, [2 * a + d, d / 2, 2 * d], `The difference: ${a + d} − ${a}.`); }),
  f('physics.waves', 'pipe', 2, 5, (i) => { const l = at([0.5, 0.25, 0.85, 1, 0.17], i); return q(`What is the lowest frequency of a pipe ${num(l)} m long that is closed at one end? Sound travels at 340 m/s.`, 340 / (4 * l), [340 / (2 * l), 340 / l, 340 * l], `f = v/4l = 340/(4 × ${num(l)}).`, ' Hz', 1); }),
  f('physics.electrostatics', 'coulomb', 2, 5, (i) => { const [a, b, r] = at([[2, 3, 3], [4, 1, 2], [5, 2, 3], [1, 1, 1], [6, 4, 6]] as const, i); return q(`Two charges of ${a} µC and ${b} µC are ${r} m apart. The force between them is (k = 9 × 10⁹)`, 9 * a * b / (r * r), [9 * a * b / r, 9 * (a + b) / (r * r), a * b / (r * r)], `9 × 10⁹ × ${a} × 10⁻⁶ × ${b} × 10⁻⁶/${r}² = ${num(9 * a * b / (r * r))} × 10⁻³ N.`, ' × 10⁻³ N'); }),
  f('physics.electrostatics', 'series-capacitors', 2, 5, (i) => { const [a, b] = at([[3, 6], [4, 4], [2, 6], [6, 12], [10, 15]] as const, i); const par = i % 2 === 1; return q(`Capacitors of ${a} µF and ${b} µF are joined in ${par ? 'parallel' : 'series'}. Together they are`, par ? a + b : a * b / (a + b), [par ? a * b / (a + b) : a + b, a * b, Math.abs(b - a) || a], par ? `In parallel they add: ${a} + ${b}.` : `ab/(a + b) = ${a * b}/${a + b}.`, ' µF'); }),
  f('physics.electrostatics', 'capacitor-energy', 2, 5, (i) => { const C = at([10, 20, 100, 50, 4], i); const V = at([100, 200, 20, 40, 500], i); return q(`The energy stored in a capacitor of ${C} µF at ${V} V is`, C * V * V / 2 / 1000, [C * V * V / 1000, C * V / 2 / 1000, C * V / 1000], `½CV² = ½ × ${C} × 10⁻⁶ × ${V}².`, ' mJ'); }),
  f('physics.current', 'ohm', 1, 6, (i) => { const V = at([12, 24, 220, 6, 110, 9], i); const R = at([4, 8, 44, 3, 22, 4.5], i); return q(`A ${V} V battery is connected across ${num(R)} ohms. The current is`, V / R, [V * R, R / V, V / R / 2], `I = V/R = ${V}/${num(R)}.`, ' A'); }),
  f('physics.current', 'parallel', 2, 6, (i) => { const [a, b] = at([[3, 6], [4, 12], [10, 10], [20, 30], [6, 12], [5, 20]] as const, i); return q(`Resistors of ${a} Ω and ${b} Ω are joined in parallel. Together they are`, a * b / (a + b), [a + b, (a + b) / 2, a * b], `ab/(a + b) = ${a * b}/${a + b}.`, ' Ω'); }),
  f('physics.current', 'units-of-power', 1, 6, (i) => { const P = at([100, 60, 1500, 2000, 40, 750], i); const h = at([10, 5, 2, 3, 8, 4], i); const d = at([30, 30, 30, 10, 30, 30], i); return q(`An appliance of ${num(P)} W runs ${h} hours a day. In ${d} days it uses how many units (kWh)?`, P * h * d / 1000, [P * h / 1000, P * d / 1000, P * h * d / 100], `${num(P)} × ${h} × ${d}/1000.`); }),
  f('physics.current', 'bulb-resistance', 2, 5, (i) => { const P = at([100, 60, 40, 50, 25], i); const V = at([200, 120, 200, 100, 100], i); return q(`A bulb is marked ${P} W, ${V} V. Its resistance when lit is`, V * V / P, [V / P, P / V, P * V], `R = V²/P = ${V}²/${P}.`, ' Ω'); }),
  f('physics.current', 'cell', 2, 5, (i) => { const E = at([12, 6, 10, 9, 2], i); const r = at([1, 0.5, 1, 1, 0.5], i); const R = at([5, 2.5, 4, 8, 1.5], i); return q(`A cell of ${E} V has an inner resistance of ${num(r)} Ω. It feeds ${num(R)} Ω. The voltage across its ends is`, E * R / (R + r), [E, E * r / (R + r), E * (R + r) / R], `I = ${E}/${num(R + r)} = ${num(E / (R + r))} A, and V = I × ${num(R)}.`, ' V'); }),
  f('physics.magnetism', 'wire', 1, 6, (i) => { const B = at([0.5, 2, 0.2, 1.5, 0.4, 0.8], i); const I = at([4, 3, 10, 2, 5, 5], i); const l = at([0.5, 0.2, 0.5, 1, 2, 0.25], i); return q(`A wire ${num(l)} m long carries ${I} A at a right angle to a field of ${num(B)} T. The force on it is`, B * I * l, [B * I, B * I / l, I * l], `F = BIl = ${num(B)} × ${I} × ${num(l)}.`, ' N', 3); }),
  f('physics.magnetism', 'transformer', 1, 6, (i) => { const V = at([220, 440, 220, 110, 230, 440], i); const N = at([1000, 2000, 500, 200, 1150, 880], i); const n = at([50, 1000, 1500, 400, 60, 220], i); return q(`A transformer has ${num(N)} turns on the first coil and ${num(n)} on the second. ${V} V goes in. What comes out?`, V * n / N, [V * N / n, V, V * n / N / 2], `V₂ = ${V} × ${num(n)}/${num(N)}.`, ' V'); }),
  f('physics.magnetism', 'induced', 2, 5, (i) => { const N = at([100, 200, 50, 500, 20], i); const d = at([0.02, 0.01, 0.1, 0.004, 0.5], i); const t = at([0.1, 0.5, 0.2, 0.1, 2], i); return q(`The flux through a coil of ${N} turns changes by ${num(d, 3)} Wb in ${num(t)} s. The induced voltage is`, N * d / t, [d / t, N * d * t, N * d], `N·ΔΦ/Δt = ${N} × ${num(d, 3)}/${num(t)}.`, ' V'); }),
  f('physics.magnetism', 'peak', 1, 4, (i) => { const V = at([220, 230, 110, 440], i); return q(`The mains gives ${V} V (rms). The peak voltage is about`, V * Math.SQRT2, [V, V / Math.SQRT2, V * 2], `V × √2 = ${V} × 1.414.`, ' V', 0); }),
  f('physics.optics', 'mirror', 2, 5, (i) => { const [u, F] = at([[30, 20], [60, 20], [15, 10], [40, 30], [36, 12]] as const, i); return q(`An object stands ${u} cm in front of a concave mirror with a focal length of ${F} cm. How far from the mirror is the image?`, u * F / (u - F), [u * F / (u + F), u - F, u + F], `1/v = 1/${F} − 1/${u}. The image is real, in front of the mirror.`, ' cm'); }),
  f('physics.optics', 'power', 1, 6, (i) => { const F = at([50, 25, 20, 40, 10, 200], i); return q(`The power of a converging lens with a focal length of ${F} cm is`, 100 / F, [F / 100, 1 / F, 200 / F], `P = 1/f with f in metres: 1/${num(F / 100)}.`, ' D', 3); }),
  f('physics.optics', 'light-speed', 1, 5, (i) => { const n = at([1.5, 1.33, 2, 1.6, 2.4], i); return q(`Light goes into a material with a refractive index of ${num(n)}. Its speed there is about (c = 3 × 10⁸ m/s)`, 3 / n, [3 * n, 3, 1 / n], `v = c/n = 3 × 10⁸/${num(n)}.`, ' × 10⁸ m/s'); }),
  f('physics.optics', 'mirrors-angle', 2, 4, (i) => { const a = at([60, 90, 45, 30], i); return q(`Two plane mirrors stand at ${a}° to each other, with an object on the middle line. How many images are seen?`, 360 / a - 1, [360 / a, 360 / a + 1, 180 / a], `360/${a} − 1.`); }),
  f('physics.modern', 'half-life', 1, 6, (i) => { const T = at([5, 10, 8, 3, 20, 6], i); const n = at([3, 2, 4, 2, 5, 3], i); return w(`A substance has a half life of ${T} days. What part of it is left after ${T * n} days?`, `1/${2 ** n}`, [`1/${n}`, `1/${2 * n + (2 * n === 2 ** n ? 2 : 0)}`, `1/${2 ** (n + 1)}`], `${n} half lives: (½)${up(n)}.`); }),
  f('physics.modern', 'hydrogen', 2, 3, (i) => { const n = i + 2; return q(`The energy of the electron in hydrogen in level ${n} is (the lowest is −13.6 eV)`, 13.6 / (n * n), [13.6 / n, 13.6 * n, 13.6 / (n + 1) ** 2], `−13.6/${n}².`, ' eV below zero'); }),
  f('physics.modern', 'photo', 2, 5, (i) => { const E = at([5, 4.2, 6, 3.5, 7.1], i); const W = at([2, 2.2, 4.5, 2.3, 4.6], i); return q(`Light with photons of ${num(E)} eV falls on a metal with a work function of ${num(W)} eV. The greatest kinetic energy of the electrons is`, E - W, [E + W, E, W], `${num(E)} − ${num(W)}.`, ' eV'); }),
];

const MATHS: Family[] = [
  f('maths.sets', 'both', 2, 6, (i) => { const n = at([50, 60, 100, 80, 120, 40], i); const a = at([30, 35, 65, 50, 70, 25], i); const b = at([28, 40, 55, 45, 80, 22], i); const none = at([5, 3, 10, 5, 0, 4], i); return q(`In a class of ${n}, ${a} play cricket, ${b} play football${none ? `, and ${none} play neither` : ' and everybody plays at least one'}. How many play both?`, a + b - (n - none), [a + b - n + none + 5, n - none - a, Math.abs(a - b)], `${a} + ${b} − ${n - none}.`); }),
  f('maths.sets', 'subsets', 1, 4, (i) => { const n = i + 3; return q(`How many subsets does a set with ${n} elements have?`, 2 ** n, [2 * n, n * n, 2 ** n - 1], `Each element is in or out: 2${up(n)}.`); }),
  f('maths.sets', 'inside', 1, 6, (i) => { const a = at([2, 3, 1, 4, 2, 5], i); const b = at([1, -2, 4, -1, 3, -3], i); const x = at([2, 1, 3, 2, -1, 1], i); const g = x * x; return q(`f(x) = ${a === 1 ? '' : a}x ${b < 0 ? '−' : '+'} ${Math.abs(b)} and g(x) = x². What is f(g(${num(x)}))?`, a * g + b, [(a * x + b) ** 2, a * x + b, (a * g + b) * 2], `g(${num(x)}) = ${g}, then ${a} × ${g} ${b < 0 ? '−' : '+'} ${Math.abs(b)}.`); }),
  f('maths.quadratics', 'roots', 1, 6, (i) => { const r = at([2, 3, 1, 4, 2, 5], i); const s = at([5, 4, 6, 7, 3, 6], i); return w(`The roots of x² − ${r + s}x + ${r * s} = 0 are`, `${r} and ${s}`, [`−${r} and −${s}`, `${r + 1} and ${s + 1}`, `1 and ${r * s === 6 && r === 1 ? 5 : r * s}`], `(x − ${r})(x − ${s}) = 0.`); }),
  f('maths.quadratics', 'squares-of-roots', 2, 5, (i) => { const S = at([5, 7, 6, 4, 9], i); const P = at([3, 5, 4, 2, 10], i); return q(`α and β are the roots of x² − ${S}x + ${P} = 0. What is α² + β²?`, S * S - 2 * P, [S * S, S * S + 2 * P, S * S - P], `(α + β)² − 2αβ = ${S * S} − ${2 * P}.`); }),
  f('maths.quadratics', 'equal', 2, 5, (i) => { const b = at([4, 6, 8, 10, 12], i); return q(`For which value of k does x² − ${b}x + k = 0 have equal roots?`, b * b / 4, [b * b, b / 2, 4 * b], `b² = 4ac: ${b * b} = 4k.`); }),
  f('maths.quadratics', 'modulus', 1, 5, (i) => { const [a, b, c] = at([[3, 4, 5], [5, 12, 13], [8, 6, 10], [8, 15, 17], [7, 24, 25]] as const, i); return q(`The modulus of the complex number ${a} − ${b}i is`, c, [a + b, a * a + b * b, b - a || 1], `√(${a}² + ${b}²).`); }),
  f('maths.quadratics', 'power-of-i', 1, 5, (i) => { const n = at([25, 38, 47, 60, 101], i); const v = ['1', 'i', '−1', '−i']; const r = v[n % 4]!; const o = v.filter((x) => x !== r) as [string, string, string]; return w(`The value of i${up(n)} is`, r, o, `${n} leaves the remainder ${n % 4} when divided by 4.`); }),
  f('maths.series', 'ap-term', 1, 6, (i) => { const a = at([3, 5, 2, 7, 10, 4], i); const d = at([4, 3, 5, 6, 2, 7], i); const n = at([10, 15, 12, 20, 25, 11], i); return q(`Which is the ${n}th term of ${a}, ${a + d}, ${a + 2 * d}, …?`, a + (n - 1) * d, [a + n * d, n * d, a + (n - 2) * d], `${a} + ${n - 1} × ${d}.`); }),
  f('maths.series', 'ap-sum', 2, 5, (i) => { const n = at([20, 50, 100, 30, 40], i); return q(`The sum of the whole numbers from 1 to ${n} is`, n * (n + 1) / 2, [n * n / 2, n * (n - 1) / 2, n * (n + 1)], `${n} × ${n + 1}/2.`); }),
  f('maths.series', 'gp-endless', 2, 5, (i) => { const a = at([8, 6, 12, 9, 10], i); const k = at([2, 3, 4, 3, 5], i); return q(`The sum of the endless series ${a} + ${frac(a, k)} + ${frac(a, k * k)} + … is`, a * k / (k - 1), [a * k, a * 2 + 1, a + a / k], `a/(1 − r) = ${a}/(1 − 1/${k}).`); }),
  f('maths.series', 'gp-term', 1, 5, (i) => { const a = at([2, 3, 1, 5, 4], i); const r = at([3, 2, 4, 2, 3], i); const n = at([5, 6, 5, 7, 4], i); return q(`Which is the ${n}th term of ${a}, ${a * r}, ${a * r * r}, …?`, a * r ** (n - 1), [a * r ** n, a * r * (n - 1), a * r ** (n - 2)], `${a} × ${r}${up(n - 1)}.`); }),
  f('maths.counting', 'committee', 1, 6, (i) => { const n = at([7, 8, 10, 6, 9, 12], i); const r = at([3, 2, 3, 4, 3, 2], i); return q(`In how many ways can ${r} people be chosen out of ${n}?`, choose(n, r), [fact(n) / fact(n - r), n * r, choose(n, r) + n], `${n}!/(${r}! × ${n - r}!).`); }),
  f('maths.counting', 'mixed-committee', 2, 5, (i) => { const [m, b, c, d] = at([[5, 4, 2, 1], [6, 3, 2, 2], [4, 5, 2, 2], [7, 4, 1, 2], [5, 5, 3, 1]] as const, i); return q(`A team of ${c} officers and ${d} ${d === 1 ? 'cadet' : 'cadets'} is chosen from ${m} officers and ${b} cadets. In how many ways?`, choose(m, c) * choose(b, d), [choose(m, c) + choose(b, d), choose(m + b, c + d), m * b * c], `Choose each group, then multiply: ${choose(m, c)} × ${choose(b, d)}.`); }),
  f('maths.counting', 'terms', 1, 4, (i) => { const n = at([5, 6, 8, 10], i); return q(`The sum of the coefficients in (1 + x)${up(n)} is`, 2 ** n, [n * n, 2 * n, n + 1], `Put x = 1: 2${up(n)}.`); }),
  f('maths.counting', 'coefficient', 2, 5, (i) => { const n = at([5, 6, 7, 8, 9], i); const r = at([2, 3, 2, 3, 2], i); return q(`The coefficient of x${up(r)} in (1 + x)${up(n)} is`, choose(n, r), [choose(n, r - 1), n * r, choose(n + 1, r)], `${n}!/(${r}! × ${n - r}!).`); }),
  f('maths.matrices', 'determinant', 1, 6, (i) => { const [a, b, c, d] = at([[3, 2, 4, 5], [6, 1, 3, 2], [7, 3, 2, 4], [5, 4, 3, 6], [8, 3, 5, 2], [4, -1, 2, 3]] as const, i); return q(`The value of the determinant | ${num(a)}  ${num(b)} ; ${num(c)}  ${num(d)} |, with rows (${num(a)}, ${num(b)}) and (${num(c)}, ${num(d)}), is`, a * d - b * c, [a * d + b * c, a * b - c * d, a * c - b * d], `${num(a)} × ${num(d)} − ${num(b)} × ${num(c)}.`); }),
  f('maths.matrices', 'scaled', 2, 5, (i) => { const D = at([5, 4, 3, 2, 6], i); const k = at([2, 3, 2, 3, 2], i); const n = at([3, 2, 4, 3, 2], i); return q(`A is a ${n} × ${n} matrix with |A| = ${D}. What is |${k}A|?`, k ** n * D, [k * D, k * n * D, (k * D) ** n], `k comes out of each row: ${k}${up(n)} × ${D}.`); }),
  f('maths.matrices', 'singular', 2, 5, (i) => { const [a, b, c] = at([[2, 6, 5], [3, 4, 9], [4, 8, 7], [5, 10, 3], [2, 3, 8]] as const, i); return q(`The matrix with rows (${a}, ${b}) and (${c}, x) has no inverse. What is x?`, b * c / a, [a * c / b, a * b / c, b * c], `${a}x − ${b} × ${c} = 0.`); }),
  f('maths.trigonometry', 'tower', 2, 5, (i) => { const d = at([30, 50, 100, 20, 60], i); const g = at([45, 60, 30, 60, 45], i); const tan = g === 45 ? '' : g === 60 ? '√3' : '/√3'; const right = g === 30 ? `${d}/√3 m` : `${d}${tan} m`; const wrong = [`${d}√3 m`, `${d}/√3 m`, `${d} m`, `${d / 2} m`, `${d * 2} m`].filter((x) => x !== right).slice(0, 3) as [string, string, string]; return w(`From a point ${d} m from the foot of a lighthouse, its top is seen at ${g}° above the level. How high is it?`, right, wrong, `h = d·tan ${g}°.`); }),
  f('maths.trigonometry', 'radians', 1, 6, (i) => { const a = at([30, 45, 60, 120, 135, 150], i); const g = gcd(a, 180); const show = (n: number, d: number) => `${n === 1 ? '' : n}π${d === 1 ? '' : `/${d}`}`; const right = show(a / g, 180 / g); const wrong = [show(1, 5), show(3, 5), show(2, 5), show(5, 3)].filter((x) => x !== right).slice(0, 3) as [string, string, string]; return w(`In radians, ${a}° is`, right, wrong, `${a} × π/180.`); }),
  f('maths.trigonometry', 'other-ratio', 1, 5, (i) => { const [a, b, c] = at([[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [4, 3, 5]] as const, i); return w(`For an angle A between 0° and 90°, sin A = ${a}/${c}. What is tan A?`, `${a}/${b}`, [`${b}/${a}`, `${b}/${c}`, `${c}/${b}`], `The other side is √(${c}² − ${a}²) = ${b}.`); }),
  f('maths.lines', 'slope', 1, 5, (i) => { const [x, y, X, Y] = at([[1, 2, 4, 8], [2, 1, 6, 9], [0, 3, 5, 18], [1, 5, 3, 1], [2, 7, 5, 1]] as const, i); const m = (Y - y) / (X - x); return q(`The slope of the line through (${x}, ${y}) and (${X}, ${Y}) is`, m, [-m, 1 / m, m + 1], `(${Y} − ${y})/(${X} − ${x}).`); }),
  f('maths.lines', 'point-line', 2, 5, (i) => { const [a, b, c, x, y, h] = at([[3, 4, 5, 1, 3, 5], [4, 3, -5, 2, 4, 5], [5, 12, 1, 1, 2, 13], [3, 4, -10, 0, 0, 5], [8, 6, 10, 2, 4, 10]] as const, i); const t = a * x + b * y + c; return q(`How far is the point (${x}, ${y}) from the line ${a}x + ${b}y ${c < 0 ? '−' : '+'} ${Math.abs(c)} = 0?`, Math.abs(t) / h, [Math.abs(t), Math.abs(t) / (a + b), Math.abs(t) / h + 1], `|${num(t)}|/√(${a}² + ${b}²).`); }),
  f('maths.lines', 'radius', 2, 5, (i) => { const [g, k, r] = at([[2, 3, 5], [1, 2, 3], [3, 4, 6], [4, 1, 5], [2, 1, 4]] as const, i); const c = g * g + k * k - r * r; return q(`The radius of the circle x² + y² + ${2 * g}x − ${2 * k}y ${c < 0 ? '−' : '+'} ${Math.abs(c)} = 0 is`, r, [r * r, g + k, Math.abs(c)], `√(${g}² + ${k}² − (${num(c)})).`); }),
  f('maths.lines', 'distance', 1, 5, (i) => { const [x, y, dx, dy, h] = at([[1, 2, 3, 4, 5], [2, -1, 6, 8, 10], [0, 3, 5, 12, 13], [-1, 1, 8, 6, 10], [3, 3, 9, 12, 15]] as const, i); return q(`The distance between (${num(x)}, ${num(y)}) and (${num(x + dx)}, ${num(y + dy)}) is`, h, [dx + dy, h * h, dy - dx], `√(${dx}² + ${dy}²).`); }),
  f('maths.conics', 'focus', 1, 5, (i) => { const a = at([2, 3, 5, 1, 4], i); return w(`The focus of the parabola y² = ${4 * a}x is at`, `(${a}, 0)`, [`(0, ${a})`, `(${4 * a}, 0)`, `(−${a}, 0)`], `4a = ${4 * a}, so a = ${a}.`); }),
  f('maths.conics', 'latus', 2, 5, (i) => { const a = at([2, 3, 5, 6, 4], i); return q(`The length of the latus rectum of y² = ${4 * a}x is`, 4 * a, [a, 2 * a, 8 * a], `It is 4a.`); }),
  f('maths.conics', 'eccentricity', 2, 4, (i) => { const [a, b, c] = at([[5, 4, 3], [5, 3, 4], [13, 12, 5], [13, 5, 12]] as const, i); return w(`The eccentricity of the ellipse x²/${a * a} + y²/${b * b} = 1 is`, `${c}/${a}`, [`${b}/${a}`, `${a}/${c}`, `${c}/${b}`], `√(1 − ${b * b}/${a * a}) = ${c}/${a}.`); }),
  f('maths.derivatives', 'power', 1, 6, (i) => { const a = at([3, 2, 5, 4, 1, 6], i); const n = at([4, 5, 3, 2, 6, 3], i); const x = at([1, 1, 2, 3, 1, 2], i); return q(`What is the derivative of ${a === 1 ? '' : a}x${up(n)} at x = ${x}?`, a * n * x ** (n - 1), [a * x ** n, n * x ** (n - 1), a * n * x ** n], `${a * n}x${up(n - 1)}, with x = ${x}.`); }),
  f('maths.derivatives', 'limit-factor', 2, 5, (i) => { const a = i + 2; return q(`The limit of (x² − ${a * a})/(x − ${a}) as x goes to ${a} is`, 2 * a, [0, a, a * a], `(x − ${a})(x + ${a})/(x − ${a}) = x + ${a}.`); }),
  f('maths.derivatives', 'limit-sine', 2, 5, (i) => { const a = at([3, 5, 4, 2, 6], i); const b = at([2, 4, 1, 5, 4], i); return q(`The limit of (sin ${a}x)/(${b === 1 ? '' : b}x) as x goes to 0 is`, a / b, [b / a, 1, 0], `sin ${a}x behaves like ${a}x.`); }),
  f('maths.derivatives', 'limit-infinity', 2, 5, (i) => { const a = at([3, 6, 5, 8, 9], i); const b = at([2, 4, 1, 5, 3], i); return q(`The limit of (${a}x² + 5x)/(${b === 1 ? '' : b}x² − 1) as x grows without end is`, a / b, [0, b / a, 5], `Only the highest powers count.`); }),
  f('maths.uses', 'rate', 2, 5, (i) => { const r = at([5, 10, 7, 4, 3], i); const v = at([2, 3, 2, 5, 4], i); return w(`The radius of an oil patch grows at ${v} m/s. How fast does its area grow when the radius is ${r} m?`, `${2 * r * v}π m²/s`, [`${r * r}π m²/s`, `${r * v}π m²/s`, `${4 * r * v}π m²/s`], `dA/dt = 2πr·dr/dt = 2π × ${r} × ${v}.`); }),
  f('maths.uses', 'product', 2, 5, (i) => { const s = at([20, 16, 30, 24, 50], i); return q(`Two positive numbers have the sum ${s}. The greatest possible product is`, s * s / 4, [s * s / 2, s * 2, s * s / 4 - 1], `Both are ${s / 2}.`); }),
  f('maths.uses', 'tangent', 1, 5, (i) => { const a = at([1, 2, 3, 1, 2], i); const b = at([3, -1, 2, -4, 5], i); const x = at([2, 1, 1, 3, 2], i); const s = 2 * a * x + b; return q(`What is the slope of the tangent to y = ${a === 1 ? '' : a}x² ${b < 0 ? '−' : '+'} ${Math.abs(b)}x at x = ${x}?`, s, [a * x * x + b * x, 2 * a * x, a * x + b], `dy/dx = ${2 * a}x ${b < 0 ? '−' : '+'} ${Math.abs(b)}, with x = ${x}.`); }),
  f('maths.uses', 'lowest', 2, 5, (i) => { const h = at([2, 3, 1, 4, 5], i); const k = at([3, 1, 4, 2, 6], i); return q(`The smallest value of x² − ${2 * h}x + ${h * h + k} is`, k, [h, h * h + k, h * h], `It is (x − ${h})² + ${k}.`); }),
  f('maths.integration', 'definite', 1, 6, (i) => { const n = at([2, 3, 2, 1, 3, 4], i); const b = at([3, 2, 6, 4, 4, 2], i); return q(`The integral of x${n === 1 ? '' : up(n)} from 0 to ${b} is`, b ** (n + 1) / (n + 1), [b ** (n + 1), b ** n / n, n * b ** (n - 1)], `[x${up(n + 1)}/${n + 1}] from 0 to ${b}.`); }),
  f('maths.integration', 'line', 1, 5, (i) => { const a = at([2, 4, 6, 3, 8], i); const b = at([3, 1, 2, 5, 1], i); const u = at([2, 3, 1, 4, 2], i); return q(`The integral of ${a}x + ${b} from 0 to ${u} is`, a * u * u / 2 + b * u, [a * u + b, a * u * u + b * u, a * u * u / 2 + b], `${num(a / 2)} × ${u}² + ${b} × ${u}.`); }),
  f('maths.integration', 'area', 2, 5, (i) => { const a = at([3, 6, 2, 4, 1], i); return q(`The area between y = x² and the line y = ${a}x is`, a ** 3 / 6, [a ** 3 / 3, a ** 3 / 2, a * a], `∫(${a}x − x²)dx from 0 to ${a} = ${a}³/6.`, ''); }),
  f('maths.equations', 'exponential', 2, 5, (i) => { const k = at([2, 3, 4, 5, 6], i); const c = at([5, 2, 3, 4, 7], i); return w(`dy/dx = ${k}y, and y = ${c} at x = 0. Then y is`, `${c}e^(${k}x)`, [`${k}e^(${c}x)`, `e^(${k}x) + ${c}`, `${c}x + ${k}`], `y = Ce^(kx), and x = 0 gives C = ${c}.`); }),
  f('maths.equations', 'separate', 2, 5, (i) => { const n = at([2, 3, 4, 5, 6], i); return w(`The general solution of dy/dx = ${n}x${n === 2 ? '' : up(n - 1)} is`, `y = x${up(n)} + C`, [`y = ${n}x${up(n)} + C`, `y = x${n === 2 ? '' : up(n - 1)} + C`, `y = ${n * (n - 1)}${n === 2 ? '' : n === 3 ? 'x' : `x${up(n - 2)}`} + C`], 'Integrate both sides.'); }),
  f('maths.vectors', 'dot', 1, 6, (i) => { const [a, b, c, d, e, g] = at([[2, 3, 1, 4, 1, 2], [1, -2, 3, 3, 1, 2], [5, 0, 2, 1, 4, 3], [2, 2, 1, 3, -1, 4], [1, 4, 2, 2, 3, -1], [3, 1, 5, 2, 2, 1]] as const, i); const r = a * d + b * e + c * g; return q(`a = (${num(a)}, ${num(b)}, ${num(c)}) and b = (${num(d)}, ${num(e)}, ${num(g)}). What is a·b?`, r, [r + 2, a + b + c + d + e + g, r - 3], `${num(a)} × ${num(d)} + ${num(b)} × ${num(e)} + ${num(c)} × ${num(g)}.`); }),
  f('maths.vectors', 'length', 1, 5, (i) => { const [a, b, c, l] = at([[2, 3, 6, 7], [1, 2, 2, 3], [4, 4, 7, 9], [2, 6, 9, 11], [3, 4, 12, 13]] as const, i); return q(`The length of the vector ${a === 1 ? '' : a}i + ${b}j − ${c}k is`, l, [a + b + c, l * l, a + b], `√(${a * a} + ${b * b} + ${c * c}).`); }),
  f('maths.vectors', 'perpendicular', 2, 5, (i) => { const [a, b, c, d, e] = at([[2, 3, 1, 1, 2], [1, 4, 2, 2, 3], [3, 1, 2, 2, 4], [4, 2, 1, 1, 3], [1, 2, 3, 3, 3]] as const, i); return q(`For which x are (${a}, ${b}, −${c}) and (${d}, ${e}, x) at a right angle?`, (a * d + b * e) / c, [(a * d - b * e) / c || 1, a * d + b * e + 1, (a * d + b * e) / c + 2], `${a * d} + ${b * e} − ${c === 1 ? '' : c}x = 0.`); }),
  f('maths.probability', 'balls', 1, 6, (i) => { const r = at([3, 4, 5, 2, 6, 7], i); const b = at([5, 6, 7, 6, 4, 3], i); return w(`A bag holds ${r} red and ${b} blue balls. One is drawn. The probability that it is red is`, frac(r, r + b), [frac(b, r + b), `${r}/${b}`, `1/${r + b + 1}`], `${r} of ${r + b}.`); }),
  f('maths.probability', 'both-hit', 2, 5, (i) => { const a = at([2, 2, 4, 2, 3], i); const b = at([3, 4, 5, 5, 6], i); return w(`A solves a problem with probability 1/${a}, B with probability 1/${b}, each alone. The probability that at least one solves it is`, frac(a * b - (a - 1) * (b - 1), a * b), [frac(1, a * b), frac((a - 1) * (b - 1), a * b), frac(a + b, a * b)], `1 − ${a - 1}/${a} × ${b - 1}/${b}.`); }),
  f('maths.probability', 'mean', 1, 5, (i) => { const a = at([[4, 8, 6, 10, 12], [3, 5, 7, 9, 11], [10, 20, 15, 5, 30], [2, 4, 6, 8, 15], [12, 14, 11, 13, 20]] as const, i); const s = a.reduce((x, y) => x + y, 0); return q(`The mean of ${a.join(', ')} is`, s / 5, [s / 4, [...a].sort((x, y) => x - y)[2]!, s / 5 + 1], `${s}/5.`); }),
];

const CHEMISTRY: Family[] = [
  f('chemistry.mole', 'moles', 1, 6, (i) => { const [n, M] = at([['water (H₂O)', 18], ['carbon dioxide (CO₂)', 44], ['sodium hydroxide (NaOH)', 40], ['oxygen (O₂)', 32], ['methane (CH₄)', 16], ['calcium carbonate (CaCO₃)', 100]] as const, i); const k = at([2, 0.5, 0.25, 3, 5, 0.2], i); return q(`How many moles are in ${num(M * k)} g of ${n}?`, k, [M * k * M / 1000, 1 / k, k * 2], `The molar mass is ${M} g, and ${num(M * k)}/${M} = ${num(k)}.`); }),
  f('chemistry.mole', 'volume', 2, 5, (i) => { const [n, M] = at([['nitrogen (N₂)', 28], ['carbon dioxide (CO₂)', 44], ['oxygen (O₂)', 32], ['hydrogen (H₂)', 2], ['methane (CH₄)', 16]] as const, i); const k = at([0.5, 0.25, 2, 3, 1.5], i); return q(`What volume do ${num(M * k)} g of ${n} have at 0 °C and 1 atm?`, k * 22.4, [M * k, 22.4 / k, k * 11.2], `${num(k)} moles × 22.4 litres.`, ' litres'); }),
  f('chemistry.solutions', 'molarity', 1, 6, (i) => { const g = at([4, 20, 8, 10, 2, 40], i); const V = at([100, 500, 250, 500, 200, 1000], i); return q(`${g} g of NaOH (40 g/mol) are dissolved to make ${num(V)} mL. The molarity is`, g / 40 / (V / 1000), [g / V, g / 40, g / 40 / (V / 1000) * 2], `${num(g / 40, 3)} mol in ${num(V / 1000)} litres.`, ' M'); }),
  f('chemistry.solutions', 'dilute', 2, 5, (i) => { const M = at([2, 1, 5, 0.5, 6], i); const V = at([100, 50, 20, 200, 25], i); const W = at([500, 250, 100, 500, 150], i); return q(`${V} mL of a ${num(M)} M solution are filled up to ${W} mL. The new molarity is`, M * V / W, [M * W / V, M * V / (V + W), M / 2 * 1.1], `M₁V₁ = M₂V₂: ${num(M)} × ${V}/${W}.`, ' M', 3); }),
  f('chemistry.equilibrium', 'ph', 1, 6, (i) => { const n = at([1, 2, 3, 4, 2, 3], i); const base = i > 3; return q(`The pH of a solution of ${num(10 ** -n, 5)} M ${base ? 'NaOH' : 'HCl'} at 25 °C is`, base ? 14 - n : n, [base ? n : 14 - n, 7, 10 ** -n * 10], base ? `pOH = ${n}, so pH = 14 − ${n}.` : `[H⁺] = 10⁻${up(n)}, so pH = ${n}.`); }),
  f('chemistry.redox', 'cell', 2, 5, (i) => { const [a, A, c, C] = at([['zinc', -0.76, 'copper', 0.34], ['iron', -0.44, 'silver', 0.8], ['zinc', -0.76, 'silver', 0.8], ['magnesium', -2.37, 'copper', 0.34], ['iron', -0.44, 'copper', 0.34]] as const, i); return q(`A cell has ${a === 'iron' ? 'an' : 'a'} ${a} anode (E° = ${num(A)} V) and a ${c} cathode (E° = +${num(C)} V). Its standard voltage is`, C - A, [C + A, -A, C], `E° cathode − E° anode = ${num(C)} − (${num(A)}).`, ' V'); }),
  f('chemistry.redox', 'faraday', 3, 4, (i) => { const [m, M, n] = at([['copper', 63.5, 2], ['silver', 108, 1], ['zinc', 65.4, 2], ['aluminium', 27, 3]] as const, i); return q(`How many grams of ${m} (atomic mass ${num(M)}, taking up ${n} ${n === 1 ? 'electron' : 'electrons'} an ion) does one faraday set free?`, M / n, [M, M * n, M / (n + 1)], `One mole of electrons gives ${num(M)}/${n} g.`, ' g'); }),
  f('chemistry.kinetics', 'first-order', 2, 5, (i) => { const T = at([10, 20, 5, 30, 15], i); const n = at([3, 2, 4, 3, 2], i); return q(`A first order reaction has a half life of ${T} minutes. How much of the substance is left after ${T * n} minutes?`, 100 / 2 ** n, [100 / n, 100 - 100 / 2 ** n, 100 / 2 ** (n + 1)], `${n} half lives.`, '%'); }),
];

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const shift = (word: string, k: number) => [...word].map((c) => LETTERS[(LETTERS.indexOf(c) + k + 26) % 26]).join('');
const APTITUDE: Family[] = [
  f('aptitude.series', 'growing', 1, 6, (i) => { const a = at([2, 5, 3, 1, 7, 4], i); const d = at([3, 2, 4, 5, 3, 6], i); const v = [0, 1, 2, 3, 4, 5].map((n) => a + n * d + n * (n - 1) / 2 * 2); return q(`Which number comes next? ${v.slice(0, 5).join(', ')}, ___`, v[5]!, [v[4]! + d, v[5]! + 2, v[5]! - 2], `The steps grow by 2 each time: the next step is ${v[5]! - v[4]!}.`); }),
  f('aptitude.series', 'times-plus', 2, 6, (i) => { const a = at([1, 2, 3, 1, 4, 5], i); const m = at([2, 3, 2, 3, 2, 2], i); const c = at([1, 1, 3, 2, -1, -3], i); const v = [a]; for (let n = 0; n < 5; n++) v.push(v[n]! * m + c); return q(`Which number comes next? ${v.slice(0, 5).join(', ')}, ___`, v[5]!, [v[4]! * m, v[5]! - c * 2, v[4]! + (v[4]! - v[3]!)], `Each is ${m} times the one before, ${c < 0 ? 'less' : 'plus'} ${Math.abs(c)}.`); }),
  f('aptitude.series', 'two-mixed', 2, 5, (i) => { const a = at([3, 10, 5, 2, 20], i); const b = at([20, 4, 40, 50, 1], i); const d = at([4, 5, 3, 6, 2], i); const e = at([-2, 3, -5, -4, 5], i); const v = [a, b, a + d, b + e, a + 2 * d, b + 2 * e]; return q(`Which number comes next? ${v.join(', ')}, ___`, a + 3 * d, [b + 3 * e, a + 3 * d + e, a + 4 * d], `Two series take turns. The first one is ${a}, ${a + d}, ${a + 2 * d}.`); }),
  f('aptitude.series', 'squares', 1, 5, (i) => { const n = i + 3; const c = at([1, -1, 2, 0, 3], i); const v = [0, 1, 2, 3, 4].map((k) => (n + k) ** 2 + c); return q(`Which number comes next? ${v.slice(0, 4).join(', ')}, ___`, v[4]!, [v[4]! - 2, v[4]! + 2, v[3]! + (v[3]! - v[2]!)], `Squares${c ? ` ${c < 0 ? 'less' : 'plus'} ${Math.abs(c)}` : ''}: ${n + 4}²${c ? ` ${c < 0 ? '−' : '+'} ${Math.abs(c)}` : ''}.`); }),
  f('aptitude.coding', 'shift', 1, 6, (i) => { const word = at(['SHIP', 'PORT', 'DECK', 'CREW', 'MAST', 'WAVE'], i); const ask = at(['BOAT', 'HULL', 'BRIDGE', 'CARGO', 'STERN', 'TIDE'], i); const k = at([1, 2, 1, -1, 2, 3], i); return w(`In a code, ${word} is written ${shift(word, k)}. How is ${ask} written?`, shift(ask, k), [shift(ask, -k), ...(k < 0 ? [shift(ask, k - 1), shift(ask, 2)] : [shift(ask, k + 1), shift(ask, k + 2)])] as [string, string, string], `Each letter moves ${Math.abs(k)} ${k > 0 ? 'forward' : 'back'}.`); }),
  f('aptitude.coding', 'mirror', 2, 5, (i) => { const word = at(['SEA', 'NET', 'OAR', 'BOW', 'LOG'], i); const ask = at(['MAP', 'TUG', 'KEEL', 'DOCK', 'BUOY'], i); const m = (s: string) => [...s].map((c) => LETTERS[25 - LETTERS.indexOf(c)]).join(''); return w(`In a code, ${word} is written ${m(word)}. How is ${ask} written?`, m(ask), [shift(m(ask), 1), shift(m(ask), -1), [...m(ask)].reverse().join('')], 'A is written Z, B is written Y, and so on.'); }),
  f('aptitude.coding', 'sum', 2, 5, (i) => { const word = at(['CAB', 'BED', 'ACE', 'FAB', 'DAD'], i); const ask = at(['SEA', 'SHIP', 'PORT', 'BOAT', 'KEEL'], i); const s = (x: string) => [...x].reduce((n, c) => n + LETTERS.indexOf(c) + 1, 0); return q(`If ${word} = ${s(word)}, then ${ask} =`, s(ask), [s(ask) + 1, s(ask) - 2, s(ask) + 3], `Add the places of the letters in the alphabet: ${[...ask].map((c) => LETTERS.indexOf(c) + 1).join(' + ')}.`); }),
  f('aptitude.directions', 'walk', 2, 5, (i) => { const [a, b, h] = at([[6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17], [12, 16, 20]] as const, i); return q(`A boat goes ${a} km north, turns right and goes ${b} km. How far is it from where it began?`, h, [a + b, b - a, h + 2], `√(${a}² + ${b}²).`, ' km'); }),
  f('aptitude.percent', 'profit', 1, 6, (i) => { const c = at([400, 250, 800, 500, 1200, 600], i); const p = at([25, 20, 15, 30, 10, 35], i); return q(`Something bought for ₹${num(c)} is sold with a profit of ${p}%. The selling price in rupees is`, c * (1 + p / 100), [c + p, c * (1 - p / 100), c * p / 100], `${num(c)} × ${num(1 + p / 100)}.`); }),
  f('aptitude.percent', 'average-new', 2, 5, (i) => { const n = at([5, 9, 10, 4, 7], i); const a = at([20, 30, 25, 40, 16], i); const b = at([22, 32, 26, 42, 17], i); return q(`The average age of ${n} people is ${a}. One more joins, and the average is ${b}. How old is the new one?`, (n + 1) * b - n * a, [b, a + b - a + n, (n + 1) * b - n * a - n], `${n + 1} × ${b} − ${n} × ${a}.`); }),
  f('aptitude.percent', 'ratio', 1, 6, (i) => { const [a, b, t] = at([[2, 3, 500], [3, 5, 640], [1, 4, 350], [5, 7, 960], [4, 5, 810], [3, 7, 1000]] as const, i); return q(`₹${num(t)} is divided in the ratio ${a} : ${b}. The larger share in rupees is`, t * b / (a + b), [t * a / (a + b), t / b, t / 2], `${num(t)} × ${b}/${a + b}.`); }),
  f('aptitude.percent', 'interest', 1, 5, (i) => { const P = at([5000, 2000, 8000, 1500, 12000], i); const R = at([8, 5, 6, 10, 7], i); const T = at([3, 4, 2, 5, 2], i); return q(`The simple interest on ₹${num(P)} at ${R}% a year for ${T} years, in rupees, is`, P * R * T / 100, [P * R / 100, P * T / 100, P * R * T / 10], `PRT/100.`); }),
  f('aptitude.work', 'together', 2, 6, (i) => { const [a, b] = at([[10, 15], [12, 6], [20, 30], [12, 24], [18, 9], [30, 60]] as const, i); return q(`A does a job in ${a} days, B in ${b} days. Together they need`, a * b / (a + b), [(a + b) / 2, a + b, Math.abs(a - b)], `ab/(a + b) = ${a * b}/${a + b}.`, ' days'); }),
  f('aptitude.work', 'train', 2, 5, (i) => { const l = at([150, 120, 200, 180, 250], i); const v = at([54, 72, 36, 90, 45], i); return q(`A train ${l} m long runs at ${v} km/h. How long does it take to pass a pole?`, l / (v * 5 / 18), [l / v, l / (v * 5 / 18) * 2, v / 3.6], `${v} km/h = ${num(v * 5 / 18)} m/s, and ${l}/${num(v * 5 / 18)}.`, ' s'); }),
  f('aptitude.work', 'stream', 2, 5, (i) => { const b = at([10, 15, 12, 8, 20], i); const s = at([2, 5, 3, 2, 4], i); const d = at([24, 40, 45, 30, 48], i); return q(`A boat makes ${b} km/h in still water. The current runs at ${s} km/h. How long does it take for ${d} km with the current?`, d / (b + s), [d / (b - s), d / b, d / s], `${d}/(${b} + ${s}).`, ' hours'); }),
  f('aptitude.work', 'there-and-back', 3, 5, (i) => { const [a, b] = at([[40, 60], [30, 60], [20, 30], [12, 6], [15, 10]] as const, i); return q(`A ship goes out at ${a} km/h and comes back the same way at ${b} km/h. Its average speed is`, 2 * a * b / (a + b), [(a + b) / 2, Math.sqrt(a * b), a + b], `2ab/(a + b) = ${2 * a * b}/${a + b}.`, ' km/h', 1); }),
  f('aptitude.work', 'voyage', 1, 6, (i) => { const k = at([15, 12, 20, 14, 18, 16], i); const d = at([720, 864, 2400, 1008, 1296, 1920], i); return q(`How many days does a ship need for ${num(d)} nautical miles at ${k} knots?`, d / k / 24, [d / k, d / 24 / 24, d / k / 12], `${num(d)}/${k} = ${num(d / k)} hours, and 24 hours are a day.`, ' days'); }),
  f('aptitude.logic', 'clock', 2, 5, (i) => { const [h, m] = at([[4, 0], [2, 30], [5, 20], [8, 0], [9, 30]] as const, i); const x = Math.abs(30 * h + m / 2 - 6 * m); const r = Math.min(x, 360 - x); return q(`What is the smaller angle between the hands of a clock at ${h}:${String(m).padStart(2, '0')}?`, r, [Math.abs(30 * h - 6 * m) || 15, 180 - r, r + 15], `The hour hand is at ${num(30 * h + m / 2)}°, the minute hand at ${num(6 * m)}°.`, '°'); }),
];

const PHYSICS_EXTRA: Family[] = [
  f('physics.units', 'error-ke', 2, 16, (i) => {
    const m = at([1, 2, 3, 4], i % 4);
    const v = at([1, 2, 3, 5], Math.floor(i / 4));
    return q(`The mass of a body is measured with ${m}% error and its speed with ${v}% error. The maximum percentage error in its kinetic energy is`, m + 2 * v, [m + v, 2 * m + v, m + v * v], `K = ½mv², so ΔK/K = Δm/m + 2(Δv/v) = ${m} + 2 × ${v}.`, '%');
  }),
  f('physics.units', 'nautical-km', 1, 16, (i) => {
    const nm = at([5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 120, 150, 200, 250], i);
    return q(`A vessel sails a distance of ${nm} nautical miles. In kilometres this distance is`, nm * 1.852, [nm * 1.609, nm / 1.852, nm * 1.5], `1 nautical mile = 1.852 km, so ${nm} × 1.852 = ${num(nm * 1.852, 2)} km.`, ' km', 2);
  }),
  f('physics.motion', 'time-of-flight', 2, 16, (i) => {
    const u = at([20, 30, 40, 50, 60, 70, 80, 100], i % 8);
    const ang = i < 8 ? 30 : 90;
    const sinA = ang === 30 ? 0.5 : 1;
    const T = (2 * u * sinA) / 10;
    return q(`A projectile is launched at ${u} m/s at an angle of ${ang}° to the horizontal. Its total time of flight is (g = 10 m/s²)`, T, [T / 2, T * 2, u / 10 + 1], `T = 2u sin ${ang}° / g = 2 × ${u} × ${num(sinA)} / 10.`, ' s');
  }),
  f('physics.motion', 'avg-velocity', 1, 16, (i) => {
    const u = at([4, 6, 8, 10], i % 4);
    const [dv, t] = at([[8, 5], [12, 4], [16, 6], [20, 3]] as const, Math.floor(i / 4));
    const v = u + dv;
    return q(`A boat accelerates uniformly from ${u} m/s to ${v} m/s in ${t} s. The distance covered in this time is`, ((u + v) / 2) * t, [v * t, u * t, (v - u) * t], `s = ((u + v)/2) × t = ((${u} + ${v})/2) × ${t}.`, ' m');
  }),
  f('physics.forces', 'centripetal', 2, 16, (i) => {
    const m = at([2, 3, 4, 5], i % 4);
    const [v, r] = at([[10, 5], [12, 6], [15, 5], [20, 8]] as const, Math.floor(i / 4));
    return q(`A body of mass ${m} kg moves in a circle of radius ${r} m at a steady speed of ${v} m/s. The centripetal force on it is`, (m * v * v) / r, [(m * v) / r, m * v * v * r, (m * v * v) / (2 * r)], `F = mv²/r = ${m} × ${v}² / ${r}.`, ' N');
  }),
  f('physics.forces', 'recoil', 2, 16, (i) => {
    const [M, m, v] = at([
      [5, 0.02, 250], [4, 0.01, 400], [10, 0.05, 300], [8, 0.02, 200],
      [6, 0.03, 400], [5, 0.04, 250], [10, 0.02, 500], [4, 0.02, 300],
      [8, 0.04, 200], [6, 0.02, 300], [12, 0.03, 400], [5, 0.05, 300],
      [10, 0.04, 250], [8, 0.05, 320], [4, 0.05, 240], [6, 0.06, 200],
    ] as const, i);
    return q(`A rifle of mass ${M} kg fires a bullet of mass ${m * 1000} g at ${v} m/s. The recoil speed of the rifle is`, (m * v) / M, [(M * v) / m / 1000, (m * v) / (M + m), v / M], `By conservation of momentum, V = mv/M = ${num(m)} × ${v} / ${M}.`, ' m/s');
  }),
  f('physics.energy', 'spring-energy', 2, 16, (i) => {
    const k = at([200, 400, 500, 800], i % 4);
    const xcm = at([10, 20, 30, 50], Math.floor(i / 4));
    const x = xcm / 100;
    return q(`A spring of force constant ${k} N/m is compressed by ${xcm} cm. The elastic potential energy stored in it is`, 0.5 * k * x * x, [k * x * x, k * x, 0.5 * k * x], `U = ½kx² = ½ × ${k} × (${num(x)})².`, ' J');
  }),
  f('physics.energy', 'work-angle', 1, 16, (i) => {
    const F = at([20, 40, 60, 80], i % 4);
    const d = at([5, 8, 12, 15], Math.floor(i / 4));
    return q(`A steady force of ${F} N pulls a crate through ${d} m at an angle of 60° to the ground. The work done is`, F * d * 0.5, [F * d, F * d * 0.866, (F * d) / 4], `W = Fd cos 60° = ${F} × ${d} × 0.5.`, ' J');
  }),
  f('physics.rotation', 'rotational-ke', 2, 16, (i) => {
    const I = at([2, 4, 6, 8], i % 4);
    const wVal = at([3, 5, 10, 12], Math.floor(i / 4));
    return q(`A flywheel with moment of inertia ${I} kg·m² rotates at ${wVal} rad/s. Its rotational kinetic energy is`, 0.5 * I * wVal * wVal, [I * wVal * wVal, I * wVal, 0.5 * I * wVal], `K = ½Iω² = ½ × ${I} × ${wVal}².`, ' J');
  }),
  f('physics.rotation', 'angular-accel', 1, 16, (i) => {
    const I = at([2, 4, 5, 8], i % 4);
    const alpha = at([3, 6, 9, 12], Math.floor(i / 4));
    const tau = I * alpha;
    return q(`A constant torque of ${tau} N·m acts on a rotor of moment of inertia ${I} kg·m². Its angular acceleration is`, alpha, [tau * I, tau + I, alpha * 2], `α = τ/I = ${tau}/${I}.`, ' rad/s²');
  }),
  f('physics.gravitation', 'kepler-period', 2, 16, (i) => {
    const k = at([4, 9, 16, 25], i % 4);
    const T1 = at([1, 2, 3, 5], Math.floor(i / 4));
    const T2 = T1 * Math.round(k ** 1.5);
    return q(`A satellite has an orbital period of ${T1} ${T1 === 1 ? 'year' : 'years'}. Another satellite orbits at ${k} times the orbital radius. Its period is`, T2, [T1 * k, T1 * k * k, T1 * Math.sqrt(k)], `By Kepler third law, T₂ = T₁ × ${k}^(3/2) = ${T1} × ${Math.round(k ** 1.5)}.`, ' years');
  }),
  f('physics.matter', 'youngs-stress', 2, 16, (i) => {
    const A = at([2, 4, 5, 10], i % 4);
    const stress = at([25, 50, 75, 120], Math.floor(i / 4));
    const F = A * stress;
    return q(`A steel wire of cross-sectional area ${A} mm² carries a tensile load of ${F} N. The tensile stress in the wire is`, stress, [F * A, stress / 10, stress * 10], `Stress = F/A = ${F} N / ${A} mm² = ${stress} MPa.`, ' MPa');
  }),
  f('physics.matter', 'archimedes-upthrust', 2, 16, (i) => {
    const V = at([0.2, 0.4, 0.5, 0.8, 1.2, 1.5, 2, 2.5], i % 8);
    const sea = i >= 8;
    const rho = sea ? 1025 : 1000;
    const U = (V * rho * 10) / 1000;
    return q(`A block of volume ${num(V)} m³ is completely submerged in ${sea ? 'sea water (1025 kg/m³)' : 'fresh water (1000 kg/m³)'}. The buoyant force on it is (g = 10 m/s²)`, U, [U * 10, U / 10, V * 10], `F_b = Vρg = ${num(V)} × ${rho} × 10 N = ${num(U, 2)} kN.`, ' kN', 2);
  }),
  f('physics.heat', 'specific-heat', 1, 16, (i) => {
    const m = at([2, 3, 5, 10], i % 4);
    const dT = at([10, 20, 25, 40], Math.floor(i / 4));
    return q(`How much heat is required to raise the temperature of ${m} kg of water by ${dT} °C? (Specific heat of water = 4.2 kJ/(kg·K))`, 4.2 * m * dT, [4.2 * dT, m * dT, 4.2 * m * dT * 10], `Q = mcΔT = ${m} × 4.2 × ${dT}.`, ' kJ');
  }),
  f('physics.heat', 'first-law', 1, 16, (i) => {
    const Q = at([250, 400, 600, 850], i % 4);
    const W = at([60, 110, 150, 200], Math.floor(i / 4));
    return q(`An ideal gas absorbs ${Q} J of heat and performs ${W} J of work during expansion. The increase in its internal energy is`, Q - W, [Q + W, W, Q], `By the first law, ΔU = ΔQ − ΔW = ${Q} − ${W}.`, ' J');
  }),
  f('physics.shm', 'spring-omega', 2, 16, (i) => {
    const [k, m] = at([
      [16, 4], [36, 4], [50, 2], [72, 2],
      [98, 2], [128, 2], [100, 4], [144, 4],
      [180, 5], [200, 2], [245, 5], [300, 3],
      [320, 5], [400, 4], [500, 5], [640, 10],
    ] as const, i);
    const omega = Math.sqrt(k / m);
    return q(`A mass of ${m} kg is attached to a spring of constant ${k} N/m on a smooth surface. Its angular frequency ω is`, omega, [k / m, Math.sqrt(m / k), omega * 2], `ω = √(k/m) = √(${k}/${m}) = ${num(omega)}.`, ' rad/s');
  }),
  f('physics.waves', 'open-pipe', 2, 16, (i) => {
    const l = at([0.5, 0.25, 0.85, 1, 0.4, 0.2, 2, 1.7], i % 8);
    const v = i < 8 ? 340 : 330;
    return q(`An organ pipe ${num(l)} m long is open at both ends. If the speed of sound is ${v} m/s, its fundamental frequency is`, v / (2 * l), [v / (4 * l), v / l, (v * l) / 2], `For an open pipe, f = v/(2l) = ${v}/(2 × ${num(l)}).`, ' Hz', 1);
  }),
  f('physics.electrostatics', 'electric-field', 1, 16, (i) => {
    const qVal = at([2, 4, 5, 8], i % 4);
    const E = at([3, 6, 10, 15], Math.floor(i / 4));
    const F = qVal * E;
    return q(`A charge of ${qVal} µC experiences an electrostatic force of ${F} mN in a uniform electric field. The field strength is`, E, [F * qVal, E * 10, E / 10], `E = F/q = (${F} × 10⁻³) / (${qVal} × 10⁻⁶) = ${E} kN/C.`, ' kN/C');
  }),
  f('physics.current', 'joule-heat', 1, 16, (i) => {
    const [I, R] = at([[2, 5], [3, 4], [4, 5], [5, 2]] as const, i % 4);
    const t = at([10, 20, 30, 60], Math.floor(i / 4));
    return q(`A current of ${I} A flows through a resistor of ${R} Ω for ${t} s. The heat produced is`, I * I * R * t, [I * R * t, I * I * R, I * R * R * t], `H = I²Rt = ${I}² × ${R} × ${t}.`, ' J');
  }),
  f('physics.magnetism', 'lorentz-charge', 2, 16, (i) => {
    const qVal = at([2, 4, 5, 10], i % 4);
    const [v, B] = at([[2, 0.5], [3, 0.4], [5, 0.6], [4, 0.5]] as const, Math.floor(i / 4));
    const F = 0.1 * qVal * v * B;
    return q(`A charge of ${qVal} µC moves at ${v} × 10⁵ m/s perpendicular to a uniform magnetic field of ${num(B)} T. The magnetic force on it is`, F, [F * 10, F / 10, qVal * B], `F = qvB = (${qVal} × 10⁻⁶) × (${v} × 10⁵) × ${num(B)}.`, ' N', 2);
  }),
  f('physics.optics', 'lens-combo', 2, 16, (i) => {
    const [p1, p2] = at([
      [6, 2], [7, 2], [5, 1], [8, 4],
      [6.5, 1.5], [9, 4], [10, 5], [12, 2],
      [4.5, 2], [7.5, 2.5], [5.5, 3.5], [3, 1],
      [15, 5], [8.5, 3.5], [6, 4], [11, 1],
    ] as const, i);
    const P = p1 - p2;
    return q(`Two thin lenses of powers +${num(p1)} D and −${num(p2)} D are placed in contact. The focal length of the combination is`, 100 / P, [100 / (p1 + p2), P, 100 * P], `Combined power P = ${num(p1)} − ${num(p2)} = +${num(P)} D, so f = 100/${num(P)} cm.`, ' cm');
  }),
  f('physics.modern', 'photon-ev', 2, 16, (i) => {
    const lam = at([100, 124, 155, 200, 248, 250, 310, 400, 496, 500, 620, 800, 1000, 1240, 62, 80], i);
    return q(`Using hc = 1240 eV·nm, the energy of a photon of wavelength ${lam} nm is`, 1240 / lam, [1240 / lam / 2, (1240 / lam) * 2, lam / 124], `E = hc/λ = 1240 / ${lam}.`, ' eV', 2);
  }),
];

const MATHS_EXTRA: Family[] = [
  f('maths.sets', 'functions-count', 2, 16, (i) => {
    const m = at([2, 3, 4, 5], i % 4);
    const n = at([2, 3, 4, 5], Math.floor(i / 4));
    return q(`Set A has ${m} elements and set B has ${n} elements. The total number of functions from A to B is`, n ** m, [m ** n === n ** m ? m * n + 1 : m ** n, m * n, 2 ** (m + n)], `Each of the ${m} elements of A can map to any of the ${n} elements of B: ${n}${up(m)}.`);
  }),
  f('maths.quadratics', 'discriminant', 1, 16, (i) => {
    const [a, c] = at([[1, 2], [2, 3], [1, 5], [3, 2]] as const, i % 4);
    const b = at([5, 6, 7, 9], Math.floor(i / 4));
    return q(`The discriminant of the quadratic equation ${a === 1 ? '' : a}x² + ${b}x + ${c} = 0 is`, b * b - 4 * a * c, [b * b + 4 * a * c, b - 4 * a * c, b * b - 2 * a * c], `D = b² − 4ac = ${b}² − 4(${a})(${c}).`);
  }),
  f('maths.quadratics', 'reciprocal-roots', 2, 16, (i) => {
    const [S, P] = at([
      [5, 2], [7, 3], [9, 4], [11, 5],
      [6, 5], [8, 3], [10, 7], [12, 5],
      [7, 4], [9, 2], [11, 6], [13, 4],
      [8, 5], [13, 6], [14, 3], [15, 4],
    ] as const, i);
    return wUnique(`If α and β are the roots of x² − ${S}x + ${P} = 0, then 1/α + 1/β equals`, frac(S, P), [frac(P, S), frac(S, P + 1), frac(S + 1, P), `${S * P}`], `1/α + 1/β = (α + β)/(αβ) = ${S}/${P}.`);
  }),
  f('maths.series', 'ap-sum-general', 2, 16, (i) => {
    const [a, d] = at([[2, 3], [5, 2], [4, 5], [3, 4]] as const, i % 4);
    const n = at([10, 12, 16, 20], Math.floor(i / 4));
    const sum = (n / 2) * (2 * a + (n - 1) * d);
    return q(`The sum of the first ${n} terms of the AP with first term ${a} and common difference ${d} is`, sum, [n * (a + (n - 1) * d), sum - n, sum + a * n], `Sₙ = (n/2)[2a + (n − 1)d] = (${n}/2)[${2 * a} + ${n - 1} × ${d}].`);
  }),
  f('maths.series', 'gm-pair', 1, 16, (i) => {
    const [a, b] = at([
      [2, 8], [3, 12], [4, 16], [2, 18],
      [3, 27], [4, 25], [9, 16], [5, 20],
      [8, 18], [4, 36], [9, 25], [6, 24],
      [7, 28], [12, 27], [16, 25], [8, 32],
    ] as const, i);
    const gm = Math.round(Math.sqrt(a * b));
    return q(`The geometric mean of ${a} and ${b} is`, gm, [(a + b) / 2, a * b, gm + 2], `GM = √(${a} × ${b}) = √${a * b} = ${gm}.`);
  }),
  f('maths.counting', 'permutations', 1, 16, (i) => {
    const [n, r] = at([
      [5, 2], [5, 3], [6, 2], [6, 3],
      [7, 2], [7, 3], [8, 2], [8, 3],
      [9, 2], [10, 2], [10, 3], [4, 3],
      [6, 4], [5, 4], [9, 3], [11, 2],
    ] as const, i);
    const ans = Math.round(fact(n) / fact(n - r));
    return q(`In how many ways can ${r} distinct flags be arranged in a row from ${n} different flags?`, ans, [choose(n, r), n * r, ans / 2], `Order matters: ${n}P${r} = ${n}!/(${n - r}!) = ${ans}.`);
  }),
  f('maths.counting', 'polygon-diagonals', 2, 15, (i) => {
    const n = i + 5;
    return q(`How many diagonals does a convex ${n}-sided polygon have?`, (n * (n - 3)) / 2, [choose(n, 2), n * (n - 3), (n * (n - 1)) / 2], `n(n − 3)/2 = ${n} × ${n - 3} / 2.`);
  }),
  f('maths.matrices', 'adj-det', 2, 16, (i) => {
    const [n, d] = at([
      [3, 2], [3, 3], [3, 5], [3, 6],
      [3, 7], [3, 8], [3, 9], [3, 10],
      [4, 2], [4, 3], [4, 4], [4, 5],
      [2, 5], [2, 7], [2, 9], [2, 11],
    ] as const, i);
    return q(`If A is a ${n} × ${n} matrix with |A| = ${d}, then |adj(A)| is`, d ** (n - 1), [d ** n, d * n, d * (n - 1)], `|adj(A)| = |A|^(n − 1) = ${d}${up(n - 1)}.`);
  }),
  f('maths.trigonometry', 'max-trig', 2, 16, (i) => {
    const [a, b, r] = at([[3, 4, 5], [5, 12, 13], [8, 15, 17], [6, 8, 10]] as const, i % 4);
    const c = at([1, 2, 3, 5], Math.floor(i / 4));
    return q(`The maximum value of ${a} sin x + ${b} cos x + ${c} is`, r + c, [a + b + c, r, r - c], `Maximum of a sin x + b cos x is √(a² + b²) = ${r}, plus ${c} gives ${r + c}.`);
  }),
  f('maths.lines', 'perp-slope', 2, 16, (i) => {
    const [a, b] = at([
      [2, 3], [3, 4], [4, 5], [5, 2],
      [3, 7], [5, 6], [7, 2], [2, 5],
      [4, 7], [5, 8], [6, 5], [7, 3],
      [8, 3], [3, 5], [9, 4], [5, 4],
    ] as const, i);
    return wUnique(`What is the slope of a line perpendicular to ${a}x + ${b}y = 10?`, frac(b, a), [`−${frac(a, b)}`, frac(a, b), `−${frac(b, a)}`, frac(b, a + 1)], `The given line has slope −${a}/${b}, so a perpendicular line has slope ${b}/${a}.`);
  }),
  f('maths.lines', 'circle-area', 2, 16, (i) => {
    const r = at([3, 4, 5, 6], i % 4);
    const [h, k] = at([[1, 2], [2, 3], [4, 1], [3, 5]] as const, Math.floor(i / 4));
    const c = h * h + k * k - r * r;
    return wUnique(`The area of the circle x² + y² − ${2 * h}x − ${2 * k}y ${c < 0 ? '−' : '+'} ${Math.abs(c)} = 0 is`, `${r * r}π`, [`${2 * r}π`, `${r}π`, `${(r + 1) ** 2}π`, `${r * r * 2}π`], `Radius r = √(${h}² + ${k}² − (${num(c)})) = ${r}, so area = πr² = ${r * r}π.`);
  }),
  f('maths.conics', 'ellipse-latus', 2, 16, (i) => {
    const [a, b] = at([
      [5, 3], [5, 4], [10, 6], [10, 8],
      [8, 4], [9, 3], [9, 6], [12, 6],
      [13, 5], [13, 12], [6, 3], [15, 9],
      [16, 8], [20, 10], [4, 2], [14, 7],
    ] as const, i);
    return q(`The length of the latus rectum of the ellipse x²/${a * a} + y²/${b * b} = 1 is`, (2 * b * b) / a, [(b * b) / a, (2 * a * a) / b, 2 * b], `Latus rectum = 2b²/a = 2 × ${b * b} / ${a}.`, '', 2);
  }),
  f('maths.derivatives', 'chain-power', 2, 16, (i) => {
    const [a, b] = at([[2, 1], [3, 1], [2, 2], [3, 2]] as const, i % 4);
    const n = at([2, 3, 4, 5], Math.floor(i / 4));
    const ans = n * a * b ** (n - 1);
    return q(`What is the derivative of (${a}x + ${b})${up(n)} at x = 0?`, ans, [n * b ** (n - 1), a * b ** n, n * a * b ** n], `By the chain rule, d/dx = ${n}(${a}x + ${b})${up(n - 1)} × ${a}, evaluated at x = 0.`);
  }),
  f('maths.uses', 'cube-rate', 2, 16, (i) => {
    const a = at([2, 3, 4, 5], i % 4);
    const v = at([2, 3, 4, 6], Math.floor(i / 4));
    return q(`The edge of a cube increases at ${v} cm/s. When its edge is ${a} cm, how fast is its volume increasing?`, 3 * a * a * v, [6 * a * v, a * a * v, a ** 3 * v], `dV/dt = 3a²·(da/dt) = 3 × ${a}² × ${v}.`, ' cm³/s');
  }),
  f('maths.integration', 'def-cubic', 2, 16, (i) => {
    const b = at([2, 3, 4, 5], i % 4);
    const c = at([1, 2, 4, 6], Math.floor(i / 4));
    const ans = (b ** 3 - 1) + c * (b - 1);
    return q(`The definite integral of (3x² + ${c}) from x = 1 to x = ${b} is`, ans, [b ** 3 + c * b, 3 * b * b + c, ans - c], `[x³ + ${c}x] from 1 to ${b} = (${b ** 3} + ${c * b}) − (1 + ${c}).`);
  }),
  f('maths.equations', 'ivp-poly', 2, 16, (i) => {
    const a = at([2, 4, 6, 8], i % 4);
    const [b, c] = at([[1, 3], [2, 5], [3, 2], [4, 1]] as const, Math.floor(i / 4));
    const ans = (a / 2) * 4 + b * 2 + c;
    return q(`If dy/dx = ${a}x + ${b} and y(0) = ${c}, then y(2) equals`, ans, [2 * a + b + c, a * 4 + b * 2 + c, (a / 2) * 4 + c], `y = ${a / 2 === 1 ? '' : a / 2}x² + ${b}x + ${c}; putting x = 2 gives ${ans}.`);
  }),
  f('maths.vectors', 'cross-area', 2, 16, (i) => {
    const [p, qv, r, s] = at([
      [3, 1, 1, 4], [5, 2, 1, 3], [4, 1, 2, 5], [6, 1, 2, 3],
      [2, 5, 1, 6], [7, 2, 3, 4], [5, 1, 2, 4], [4, 3, 1, 5],
      [3, 2, 1, 7], [6, 2, 1, 4], [8, 1, 3, 2], [5, 3, 2, 6],
      [7, 1, 2, 5], [4, 2, 1, 6], [9, 2, 3, 3], [6, 3, 1, 5],
    ] as const, i);
    const area = Math.abs(p * s - qv * r);
    return q(`The area of the parallelogram with adjacent sides a = ${p}i + ${qv}j and b = ${r}i + ${s}j is`, area, [p * r + qv * s, area / 2, p * s + qv * r], `|a × b| = |${p} × ${s} − ${qv} × ${r}| = ${area}.`);
  }),
  f('maths.probability', 'conditional', 2, 16, (i) => {
    const [pab, pb] = at([
      [0.12, 0.4], [0.15, 0.5], [0.18, 0.6], [0.24, 0.8],
      [0.16, 0.4], [0.25, 0.5], [0.3, 0.6], [0.36, 0.9],
      [0.14, 0.7], [0.21, 0.7], [0.32, 0.8], [0.27, 0.9],
      [0.2, 0.5], [0.24, 0.6], [0.28, 0.7], [0.4, 0.8],
    ] as const, i);
    return q(`If P(A and B) = ${num(pab)} and P(B) = ${num(pb)}, then the conditional probability P(A | B) is`, pab / pb, [pab * pb, pb - pab, pab + pb], `P(A | B) = P(A and B)/P(B) = ${num(pab)}/${num(pb)}.`, '', 2);
  }),
];

const CHEMISTRY_EXTRA: Family[] = [
  f('chemistry.mole', 'mass-from-moles', 1, 16, (i) => {
    const [name, M] = at([
      ['sulphuric acid (H₂SO₄)', 98], ['nitric acid (HNO₃)', 63], ['sodium chloride (NaCl)', 58.5], ['ammonia (NH₃)', 17],
      ['glucose (C₆H₁₂O₆)', 180], ['hydrogen chloride (HCl)', 36.5], ['potassium hydroxide (KOH)', 56], ['sodium carbonate (Na₂CO₃)', 106],
    ] as const, i % 8);
    const k = i < 8 ? 0.5 : 2;
    return q(`What is the mass of ${num(k)} moles of ${name} (molar mass ${num(M)} g/mol)?`, M * k, [M / k, M + k, M * k * 2], `Mass = moles × molar mass = ${num(k)} × ${num(M)}.`, ' g');
  }),
  f('chemistry.mole', 'percent-comp', 2, 15, (i) => {
    const [el, comp, part, total] = at([
      ['oxygen', 'water (H₂O, 18 g/mol)', 16, 18],
      ['carbon', 'carbon dioxide (CO₂, 44 g/mol)', 12, 44],
      ['carbon', 'methane (CH₄, 16 g/mol)', 12, 16],
      ['calcium', 'calcium carbonate (CaCO₃, 100 g/mol)', 40, 100],
      ['carbon', 'calcium carbonate (CaCO₃, 100 g/mol)', 12, 100],
      ['oxygen', 'calcium carbonate (CaCO₃, 100 g/mol)', 48, 100],
      ['sodium', 'sodium hydroxide (NaOH, 40 g/mol)', 23, 40],
      ['nitrogen', 'ammonia (NH₃, 17 g/mol)', 14, 17],
      ['sulphur', 'sulphur dioxide (SO₂, 64 g/mol)', 32, 64],
      ['magnesium', 'magnesium oxide (MgO, 40 g/mol)', 24, 40],
      ['sulphur', 'sulphuric acid (H₂SO₄, 98 g/mol)', 32, 98],
      ['carbon', 'glucose (C₆H₁₂O₆, 180 g/mol)', 72, 180],
      ['iron', 'iron(III) oxide (Fe₂O₃, 160 g/mol)', 112, 160],
      ['carbon', 'ethanol (C₂H₅OH, 46 g/mol)', 24, 46],
      ['nitrogen', 'urea (NH₂CONH₂, 60 g/mol)', 28, 60],
    ] as const, i);
    const pct = (part / total) * 100;
    return q(`The percentage by mass of ${el} in ${comp} is about`, pct, [100 - pct, (part / total) * 50, part], `(${part}/${total}) × 100 = ${num(pct, 1)}%.`, '%', 1);
  }),
  f('chemistry.solutions', 'molality', 2, 16, (i) => {
    const [sol, M] = at([['NaOH', 40], ['urea', 60], ['glucose', 180], ['KCl', 74.5]] as const, i % 4);
    const [n, W] = at([[0.5, 500], [0.25, 250], [0.5, 250], [1, 500]] as const, Math.floor(i / 4));
    const g = n * M;
    const m = n / (W / 1000);
    return q(`${num(g)} g of ${sol} (molar mass ${num(M)} g/mol) is dissolved in ${W} g of water. The molality of the solution is`, m, [m / 2, m * 2, n], `Moles = ${num(n)}, solvent mass = ${num(W / 1000)} kg, so m = ${num(n)}/${num(W / 1000)}.`, ' mol/kg');
  }),
  f('chemistry.solutions', 'mole-fraction', 2, 16, (i) => {
    const [n1, n2] = at([
      [1, 3], [1, 4], [1, 9], [2, 3],
      [2, 8], [3, 7], [1, 7], [3, 5],
      [2, 6], [4, 6], [1, 1], [3, 2],
      [4, 1], [2, 18], [3, 12], [5, 15],
    ] as const, i);
    return q(`A solution contains ${n1} mol of solute and ${n2} mol of solvent. The mole fraction of the solute is`, n1 / (n1 + n2), [n2 / (n1 + n2), n1 / n2, n1 / (n1 + n2) / 2], `χ = n₁/(n₁ + n₂) = ${n1}/${n1 + n2}.`, '', 3);
  }),
  f('chemistry.solutions', 'boyle-pressure', 1, 16, (i) => {
    const [P1, V1] = at([[2, 6], [3, 8], [4, 5], [6, 4]] as const, i % 4);
    const V2 = at([2, 3, 4, 8], Math.floor(i / 4));
    return q(`A gas occupies ${V1} L at ${P1} atm pressure. At constant temperature, its pressure when compressed or expanded to ${V2} L is`, (P1 * V1) / V2, [(P1 * V2) / V1, P1 * V1, (P1 + V1) / V2], `By Boyle law, P₂ = P₁V₁/V₂ = (${P1} × ${V1})/${V2}.`, ' atm');
  }),
  f('chemistry.solutions', 'bp-elevation', 2, 16, (i) => {
    const m = at([0.5, 1, 1.5, 2, 2.5, 3, 4, 0.25], i % 8);
    const salt = i >= 8;
    const iv = salt ? 2 : 1;
    const dT = iv * 0.52 * m;
    return q(`Using K_b = 0.52 K·kg/mol for water, the boiling point elevation of a ${num(m)} m aqueous solution of ${salt ? 'NaCl (complete dissociation, i = 2)' : 'glucose (non-electrolyte, i = 1)'} is`, dT, [dT * 2, dT / 2, 0.52 + m], `ΔT_b = i·K_b·m = ${iv} × 0.52 × ${num(m)}.`, ' K', 2);
  }),
  f('chemistry.equilibrium', 'gibbs-free', 2, 16, (i) => {
    const [dH, dS] = at([[40, 100], [60, 150], [20, 100], [90, 200]] as const, i % 4);
    const T = at([300, 400, 500, 600], Math.floor(i / 4));
    const dG = dH - (T * dS) / 1000;
    return q(`For a reaction with ΔH = +${dH} kJ/mol and ΔS = +${dS} J/(mol·K) at T = ${T} K, the Gibbs free energy change ΔG is`, dG, [dH + (T * dS) / 1000, dH - dS, dG + 20], `ΔG = ΔH − TΔS = ${dH} − (${T} × ${num(dS / 1000)}) = ${num(dG)} kJ/mol.`, ' kJ/mol');
  }),
  f('chemistry.equilibrium', 'kc-from-conc', 2, 16, (i) => {
    const [A, B, C] = at([
      [1, 2, 2], [2, 2, 4], [1, 4, 2], [2, 5, 4],
      [1, 2, 4], [2, 4, 4], [1, 5, 5], [2, 3, 6],
      [4, 2, 4], [1, 3, 3], [5, 2, 5], [4, 4, 8],
      [2, 8, 4], [3, 3, 6], [1, 8, 4], [5, 5, 10],
    ] as const, i);
    const Kc = (C * C) / (A * B);
    return q(`For the equilibrium A + B ⇌ 2C, the equilibrium concentrations are [A] = ${A} M, [B] = ${B} M, and [C] = ${C} M. The equilibrium constant K_c is`, Kc, [C / (A * B), (2 * C) / (A * B), (A * B) / (C * C)], `K_c = [C]²/([A][B]) = ${C}²/(${A} × ${B}).`, '', 2);
  }),
  f('chemistry.redox', 'faraday-mass', 3, 16, (i) => {
    const [metal, M, n] = at([['silver (Ag, 108 g/mol, n = 1)', 108, 1], ['copper (Cu, 63.5 g/mol, n = 2)', 63.5, 2], ['aluminium (Al, 27 g/mol, n = 3)', 27, 3], ['zinc (Zn, 65.4 g/mol, n = 2)', 65.4, 2]] as const, i % 4);
    const [I, t] = at([[10, 965], [20, 965], [50, 965], [100, 965]] as const, Math.floor(i / 4));
    const Ffrac = (I * t) / 96500;
    const mass = (M / n) * Ffrac;
    return q(`A current of ${I} A is passed for ${t} s through a salt solution of ${metal}. Taking 1 F = 96,500 C, the mass deposited is`, mass, [M * Ffrac, mass * 2, mass / 2], `Charge = ${num(I * t)} C = ${num(Ffrac)} F, so mass = (${num(M)}/${n}) × ${num(Ffrac)}.`, ' g', 2);
  }),
  f('chemistry.redox', 'ox-state-calc', 2, 16, (i) => {
    const [el, formula, ox, why] = at([
      ['sulphur', 'H₂SO₄', '+6', '2(+1) + x + 4(−2) = 0 gives x = +6.'],
      ['sulphur', 'H₂SO₃', '+4', '2(+1) + x + 3(−2) = 0 gives x = +4.'],
      ['sulphur', 'H₂S', '−2', '2(+1) + x = 0 gives x = −2.'],
      ['nitrogen', 'HNO₃', '+5', '1 + x + 3(−2) = 0 gives x = +5.'],
      ['nitrogen', 'HNO₂', '+3', '1 + x + 2(−2) = 0 gives x = +3.'],
      ['nitrogen', 'NH₃', '−3', 'x + 3(+1) = 0 gives x = −3.'],
      ['phosphorus', 'H₃PO₄', '+5', '3(+1) + x + 4(−2) = 0 gives x = +5.'],
      ['phosphorus', 'H₃PO₃', '+3', '3(+1) + x + 3(−2) = 0 gives x = +3.'],
      ['chlorine', 'KClO₃', '+5', '1 + x + 3(−2) = 0 gives x = +5.'],
      ['chlorine', 'KClO₄', '+7', '1 + x + 4(−2) = 0 gives x = +7.'],
      ['manganese', 'MnO₂', '+4', 'x + 2(−2) = 0 gives x = +4.'],
      ['chromium', 'CrO₃', '+6', 'x + 3(−2) = 0 gives x = +6.'],
      ['carbon', 'CO₂', '+4', 'x + 2(−2) = 0 gives x = +4.'],
      ['carbon', 'CH₄', '−4', 'x + 4(+1) = 0 gives x = −4.'],
      ['oxygen', 'OF₂', '+2', 'Fluorine is always −1, so x + 2(−1) = 0 gives x = +2.'],
      ['iron', 'Fe₂O₃', '+3', '2x + 3(−2) = 0 gives x = +3.'],
    ] as const, i);
    return wUnique(`What is the oxidation number of ${el} in ${formula}?`, ox, ['+6', '+5', '+4', '+3', '+2', '−2', '−3', '+7'], why);
  }),
  f('chemistry.kinetics', 'rate-constant', 2, 16, (i) => {
    const tHalf = at([0.693, 6.93, 69.3, 693, 1.386, 13.86, 138.6, 3.465, 34.65, 2.31, 23.1, 231, 0.3465, 0.231, 0.1386, 346.5], i);
    const k = 0.693 / tHalf;
    return q(`A first-order reaction has a half-life of ${num(tHalf, 4)} s. Its rate constant k is`, k, [k * 10, k / 10, k * 2], `k = 0.693 / t½ = 0.693 / ${num(tHalf, 4)}.`, ' s⁻¹', 4);
  }),
  f('chemistry.kinetics', 'order-rate-change', 2, 16, (i) => {
    const [a, b] = at([[1, 1], [2, 1], [1, 2], [2, 2]] as const, i % 4);
    const [p, qv] = at([[2, 2], [2, 3], [3, 2], [3, 1]] as const, Math.floor(i / 4));
    const factor = p ** a * qv ** b;
    return q(`A reaction follows Rate = k[A]${a === 1 ? '' : up(a)}[B]${b === 1 ? '' : up(b)}. If [A] is multiplied by ${p} and [B] by ${qv}, the reaction rate is multiplied by`, factor, [p + qv, p * qv + 1, a * p + b * qv], `New rate factor = ${p}${up(a)} × ${qv}${up(b)} = ${factor}.`);
  }),
];

const APTITUDE_EXTRA: Family[] = [
  f('aptitude.series', 'gp-ratio', 1, 16, (i) => {
    const [a, r] = at([
      [2, 2], [3, 2], [5, 2], [7, 2],
      [1, 3], [2, 3], [4, 3], [5, 3],
      [1, 4], [2, 4], [3, 4], [9, 2],
      [6, 2], [11, 2], [3, 3], [6, 3],
    ] as const, i);
    const v = [0, 1, 2, 3, 4].map((k) => a * r ** k);
    return q(`Which number comes next? ${v.slice(0, 4).join(', ')}, ___`, v[4]!, [v[3]! + (v[3]! - v[2]!), v[4]! / 2, v[4]! + a], `Each term is multiplied by ${r}: ${v[3]} × ${r} = ${v[4]}.`);
  }),
  f('aptitude.series', 'cubes-offset', 2, 16, (i) => {
    const n = at([1, 2, 3, 4], i % 4);
    const c = at([1, 2, -2, 3], Math.floor(i / 4));
    const v = [0, 1, 2, 3, 4].map((k) => (n + k) ** 3 + c);
    return q(`Which number comes next? ${v.slice(0, 4).join(', ')}, ___`, v[4]!, [v[4]! - c * 2, v[4]! + 4, (n + 4) ** 2 + c], `Pattern is k³ ${c < 0 ? '−' : '+'} ${Math.abs(c)}: ${n + 4}³ ${c < 0 ? '−' : '+'} ${Math.abs(c)} = ${v[4]}.`);
  }),
  f('aptitude.coding', 'reverse-shift', 2, 16, (i) => {
    const pairs = [
      ['BOAT', 'DECK'], ['MAST', 'KEEL'], ['PORT', 'SHIP'], ['WAVE', 'TIDE'],
      ['HULL', 'CREW'], ['BOWS', 'STERN'], ['HELM', 'ROPE'], ['BUOY', 'DOCK'],
      ['SAIL', 'REEF'], ['GALE', 'MIST'], ['FLAG', 'BELL'], ['PIER', 'QUAY'],
      ['KNOT', 'MILE'], ['IRON', 'ZINC'], ['GOLD', 'LEAD'], ['WIND', 'RAIN'],
    ] as const;
    const [w1, w2] = at(pairs, i);
    const k = i % 2 === 0 ? 1 : 2;
    const enc = (s: string) => shift([...s].reverse().join(''), k);
    return wUnique(`In a code, ${w1} is written ${enc(w1)}. How is ${w2} written?`, enc(w2), [shift(w2, k), [...w2].reverse().join(''), shift([...w2].reverse().join(''), k + 1), shift([...w2].reverse().join(''), -k)], `Reverse the word and shift each letter forward by ${k}.`);
  }),
  f('aptitude.directions', 'net-displacement', 2, 16, (i) => {
    const [dx, dy, h] = at([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17]] as const, i % 4);
    const extra = at([2, 3, 4, 5], Math.floor(i / 4));
    return q(`A ship sails ${dy + extra} km north, then ${dx} km east, and then ${extra} km south. How far is it from the starting point?`, h, [dy + extra + dx + extra, dx + dy, h + extra], `Net north = ${dy} km, net east = ${dx} km; distance = √(${dx}² + ${dy}²) = ${h} km.`, ' km');
  }),
  f('aptitude.percent', 'compound-interest', 2, 16, (i) => {
    const P = at([1000, 2000, 4000, 5000], i % 4);
    const R = at([10, 20, 5, 15], Math.floor(i / 4));
    const ci = P * ((1 + R / 100) ** 2 - 1);
    return q(`What is the compound interest (in rupees) on ₹${num(P)} for 2 years at ${R}% per annum, compounded yearly?`, ci, [(P * R * 2) / 100, P + ci, ci * 1.1], `CI = P[(1 + R/100)² − 1] = ${num(P)} × [(1 + ${R}/100)² − 1].`);
  }),
  f('aptitude.percent', 'successive-discount', 2, 16, (i) => {
    const [d1, d2] = at([
      [10, 10], [10, 20], [20, 20], [25, 20],
      [30, 10], [30, 20], [40, 10], [40, 20],
      [15, 20], [25, 10], [50, 10], [50, 20],
      [20, 5], [30, 30], [10, 30], [25, 40],
    ] as const, i);
    const net = d1 + d2 - (d1 * d2) / 100;
    return q(`Two successive discounts of ${d1}% and ${d2}% are equivalent to a single discount of`, net, [d1 + d2, d1 + d2 + (d1 * d2) / 100, net - 2], `Effective discount = ${d1} + ${d2} − (${d1} × ${d2})/100 = ${num(net)}%.`, '%');
  }),
  f('aptitude.percent', 'cost-from-sp', 2, 16, (i) => {
    const cp = at([200, 400, 500, 800], i % 4);
    const p = at([10, 20, 25, 50], Math.floor(i / 4));
    const sp = cp * (1 + p / 100);
    return q(`An item is sold for ₹${num(sp)} at a profit of ${p}%. What was its cost price in rupees?`, cp, [sp * (1 - p / 100), sp - p, sp + cp * (p / 100)], `CP = SP / (1 + ${p}/100) = ${num(sp)} / ${num(1 + p / 100)}.`);
  }),
  f('aptitude.percent', 'two-increases', 2, 16, (i) => {
    const a = at([10, 20, 25, 30], i % 4);
    const b = at([10, 20, 40, 50], Math.floor(i / 4));
    const net = a + b + (a * b) / 100;
    return q(`A freight rate rises by ${a}% and then rises again by ${b}%. The overall percentage increase is`, net, [a + b, a + b - (a * b) / 100, (a * b) / 10], `Net % increase = ${a} + ${b} + (${a} × ${b})/100 = ${num(net)}%.`, '%');
  }),
  f('aptitude.work', 'pipes-cistern', 2, 16, (i) => {
    const [a, b] = at([
      [4, 6], [4, 12], [6, 9], [6, 18],
      [8, 12], [8, 24], [10, 15], [10, 30],
      [12, 18], [12, 36], [15, 20], [15, 30],
      [5, 10], [5, 15], [9, 18], [14, 21],
    ] as const, i);
    const ans = (a * b) / (b - a);
    return q(`An inlet pipe fills a ballast tank in ${a} hours while an outlet drains it in ${b} hours. With both open together, the tank fills in`, ans, [(a * b) / (a + b), b - a, a + b], `Time = ab/(b − a) = (${a} × ${b})/(${b} − ${a}).`, ' hours');
  }),
  f('aptitude.work', 'train-bridge', 2, 16, (i) => {
    const [L, B] = at([[120, 180], [150, 250], [200, 160], [180, 270]] as const, i % 4);
    const v = at([36, 54, 72, 90], Math.floor(i / 4));
    const speed = (v * 5) / 18;
    return q(`A train ${L} m long travelling at ${v} km/h crosses a bridge ${B} m long in`, (L + B) / speed, [L / speed, B / speed, (L + B) / v], `Total distance = ${L + B} m, speed = ${num(speed)} m/s, time = ${L + B}/${num(speed)}.`, ' s');
  }),
  f('aptitude.work', 'upstream-time', 2, 16, (i) => {
    const [b, s] = at([[12, 2], [15, 3], [14, 4], [18, 3]] as const, i % 4);
    const hrs = at([2, 3, 4, 5], Math.floor(i / 4));
    const d = (b - s) * hrs;
    return q(`A launch has a still-water speed of ${b} km/h in a river flowing at ${s} km/h. How long does it take to travel ${d} km upstream?`, hrs, [d / (b + s), d / b, hrs + 1], `Upstream speed = ${b} − ${s} = ${b - s} km/h; time = ${d}/${b - s}.`, ' hours');
  }),
  f('aptitude.work', 'men-days', 1, 16, (i) => {
    const [m1, d1, m2] = at([
      [6, 12, 9], [8, 15, 10], [10, 12, 15], [12, 10, 8],
      [9, 16, 12], [15, 8, 10], [14, 9, 6], [16, 15, 20],
      [5, 24, 15], [18, 10, 12], [20, 12, 15], [24, 5, 10],
      [8, 18, 12], [12, 14, 21], [15, 16, 24], [10, 18, 12],
    ] as const, i);
    return q(`${m1} technicians complete an engine overhaul in ${d1} days. How many days would ${m2} technicians take at the same rate?`, (m1 * d1) / m2, [(m2 * d1) / m1, d1 + (m1 - m2), (m1 + m2) / 2], `Total work = ${m1} × ${d1} = ${m1 * d1} person-days, divided by ${m2}.`, ' days');
  }),
  f('aptitude.logic', 'handshakes', 2, 15, (i) => {
    const n = i + 5;
    return q(`At a maritime summit, ${n} captains each shake hands exactly once with every other captain. How many handshakes occur in total?`, (n * (n - 1)) / 2, [n * (n - 1), n * n, n * (n - 2)], `n(n − 1)/2 = ${n} × ${n - 1} / 2.`);
  }),
];

export const FAMILIES: readonly Family[] = [
  ...PHYSICS, ...PHYSICS_EXTRA,
  ...MATHS, ...MATHS_EXTRA,
  ...CHEMISTRY, ...CHEMISTRY_EXTRA,
  ...APTITUDE, ...APTITUDE_EXTRA,
];
