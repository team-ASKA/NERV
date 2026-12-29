/**
 * Finds the faces in a small picture, on the student's own device.
 *
 * This is the YuNet network (MIT licence, github.com/opencv/opencv_zoo) written
 * out in plain code. The usual way to do this downloads a 14 MB program first;
 * this needs 106 kB, so it also starts on a cheap phone with a weak connection.
 *
 * The weights in yunet.f16.bin are the network's own as half precision floats,
 * in the order they are read below. yunet.test.ts checks the result against
 * numbers from the original runtime.
 */

export interface Face {
  /** 0 to 1. */
  score: number;
  /** In pixels of the picture, from its top left corner. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Right eye, left eye, tip of the nose, right and left corner of the mouth, as the person themselves would call them: x, y, x, y, ... */
  points: number[];
}

/** Width and height of a picture have to be multiples of this. */
export const STEP = 32;
/** Two boxes that share more than this are one face. */
const OVERLAP = 0.3;

interface Point {
  /** Weights in blocks of four results: for each input, its four weights. */
  w: Float32Array;
  b: Float32Array;
  from: number;
  to: number;
}
interface Depth {
  /** Nine weights for each channel, one position after the other. */
  w: Float32Array;
  b: Float32Array;
  n: number;
}
interface Unit {
  point: Point;
  depth: Depth;
}
/** A picture with several numbers for each pixel, which lie side by side. */
interface Map {
  data: Float32Array;
  w: number;
  h: number;
  n: number;
}

export class FaceFinder {
  private readonly first: { w: Float32Array; b: Float32Array };
  private readonly body: Unit[];
  private readonly neck: Unit[];
  private readonly heads: Record<'cls' | 'box' | 'obj' | 'points', Unit[]>;
  /** Used again for every picture of the same size, so that nothing has to be cleaned up. */
  private readonly maps = new globalThis.Map<string, Float32Array>();

  constructor(weights: Float32Array) {
    let at = 0;
    const take = (n: number) => weights.subarray(at, (at += n));
    const unit = (from: number, to: number): Unit => ({
      point: inFours(take(to * from), take(to), from, to),
      depth: { w: take(9 * to), b: take(to), n: to },
    });
    const three = (to: number) => [0, 1, 2].map(() => unit(64, to));
    this.first = { w: take(16 * 27), b: take(16) };
    this.body = [
      unit(16, 16),
      unit(16, 16), unit(16, 32),
      unit(32, 32), unit(32, 64),
      unit(64, 64), unit(64, 64),
      unit(64, 64), unit(64, 64),
      unit(64, 64), unit(64, 64),
    ];
    this.neck = three(64);
    this.heads = { cls: three(1), box: three(4), obj: three(1), points: three(10) };
    if (at !== weights.length) throw new Error('The face finder file is damaged.');
  }

  /** The faces in a picture, the clearest first. `rgba` is what a canvas gives, its sides are multiples of 32. */
  find(rgba: ArrayLike<number>, width: number, height: number, least = 0.6): Face[] {
    if (width % STEP || height % STEP || rgba.length < width * height * 4) throw new Error('The picture has the wrong size.');
    const [b0, ...rest] = this.body;
    const run = (name: string, m: Map, units: readonly Unit[]) => units.reduce((x, u, i) => this.unit(`${name}${i}`, x, u, true), m);
    let m = this.unit('a', this.begin(rgba, width, height), b0!, true);
    m = run('b', this.halve('a', m), rest.slice(0, 4));
    const eighth = run('c', this.halve('b', m), rest.slice(4, 6));
    const sixteenth = run('d', this.halve('c', eighth), rest.slice(6, 8));
    const last = run('e', this.halve('d', sixteenth), rest.slice(8, 10));
    const large = this.unit('n2', last, this.neck[0]!, true);
    const middle = this.unit('n1', this.join('j1', sixteenth, large), this.neck[1]!, true);
    const small = this.unit('n0', this.join('j0', eighth, middle), this.neck[2]!, true);
    return apart([small, middle, large].flatMap((level, i) => this.read(level, i, least)));
  }

  private room(name: string, w: number, h: number, n: number): Map {
    const key = `${name} ${w} ${h}`;
    let data = this.maps.get(key);
    if (!data) this.maps.set(key, (data = new Float32Array(w * h * n)));
    return { data, w, h, n };
  }

  /** The first layer, straight from the pixels. The network was taught with blue first. */
  private begin(rgba: ArrayLike<number>, width: number, height: number): Map {
    const out = this.room('in', width / 2, height / 2, 16);
    const { w, b } = this.first;
    const pixels = new Float32Array(27);
    for (let y = 0, o = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        for (let ky = 0, p = 0; ky < 3; ky++) {
          for (let kx = 0; kx < 3; kx++, p++) {
            const py = y + ky - 1;
            const px = x + kx - 1;
            const inside = py >= 0 && px >= 0 && py < height && px < width;
            const i = (py * width + px) * 4;
            pixels[p] = inside ? rgba[i + 2]! : 0;
            pixels[p + 9] = inside ? rgba[i + 1]! : 0;
            pixels[p + 18] = inside ? rgba[i]! : 0;
          }
        }
        for (let c = 0, k = 0; c < 16; c++) {
          let sum = b[c]!;
          for (let p = 0; p < 27; p++, k++) sum += w[k]! * pixels[p]!;
          out.data[o++] = sum > 0 ? sum : 0;
        }
      }
    }
    return out;
  }

  private unit(name: string, m: Map, u: Unit, positive: boolean): Map {
    const mixed = this.room(`${name} mixed`, m.w, m.h, u.point.to);
    mix(m, u.point, mixed.data);
    const out = this.room(name, m.w, m.h, u.point.to);
    spread(mixed, u.depth, out.data, positive);
    return out;
  }

  /** Half the size: the largest of each four neighbours. */
  private halve(name: string, m: Map): Map {
    const out = this.room(`${name} half`, m.w / 2, m.h / 2, m.n);
    const { data, n } = m;
    const row = m.w * n;
    for (let y = 0, o = 0; y < out.h; y++) {
      for (let x = 0, i = y * 2 * row; x < out.w; x++, i += 2 * n) {
        for (let c = 0; c < n; c++, o++) {
          const top = Math.max(data[i + c]!, data[i + n + c]!);
          const low = Math.max(data[i + row + c]!, data[i + row + n + c]!);
          out.data[o] = top > low ? top : low;
        }
      }
    }
    return out;
  }

  /** The finer map, with what the coarser one knows about each place added. */
  private join(name: string, fine: Map, coarse: Map): Map {
    const out = this.room(name, fine.w, fine.h, fine.n);
    const { n } = fine;
    for (let y = 0, o = 0; y < fine.h; y++) {
      for (let x = 0; x < fine.w; x++) {
        const i = ((y >> 1) * coarse.w + (x >> 1)) * n;
        for (let c = 0; c < n; c++, o++) out.data[o] = fine.data[o]! + coarse.data[i + c]!;
      }
    }
    return out;
  }

  /** The faces that one level sees. */
  private read(m: Map, level: number, least: number): Face[] {
    const head = (kind: keyof FaceFinder['heads']) => this.unit(`${kind}${level}`, m, this.heads[kind][level]!, false).data;
    const cls = head('cls');
    const obj = head('obj');
    // Most pictures hold one or two faces: where they are is only worked out for those.
    const at: number[] = [];
    for (let i = 0; i < cls.length; i++) if (Math.sqrt(sigmoid(cls[i]!) * sigmoid(obj[i]!)) >= least) at.push(i);
    if (!at.length) return [];
    const box = head('box');
    const points = head('points');
    const size = 8 << level;
    return at.map((i) => {
      const column = i % m.w;
      const row = Math.floor(i / m.w);
      const w = Math.exp(box[i * 4 + 2]!) * size;
      const h = Math.exp(box[i * 4 + 3]!) * size;
      return {
        score: Math.sqrt(sigmoid(cls[i]!) * sigmoid(obj[i]!)),
        x: (column + box[i * 4]!) * size - w / 2,
        y: (row + box[i * 4 + 1]!) * size - h / 2,
        w,
        h,
        points: Array.from({ length: 10 }, (_, k) => (points[i * 10 + k]! + (k % 2 ? row : column)) * size),
      };
    });
  }
}

const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));

function inFours(w: Float32Array, b: Float32Array, from: number, to: number): Point {
  const out = new Float32Array(w.length);
  let k = 0;
  for (let o = 0; o < to; o += 4) {
    const four = Math.min(4, to - o);
    for (let i = 0; i < from; i++) for (let r = 0; r < four; r++) out[k++] = w[(o + r) * from + i]!;
  }
  return { w: out, b, from, to };
}

const places = new Int32Array(64);
const values = new Float32Array(64);

/** Every pixel for itself: new numbers from its old ones. Two thirds of those are zero, so only the others are used. */
function mix(m: Map, { w, b, from, to }: Point, out: Float32Array): void {
  const x = m.data;
  const whole = to - (to % 4);
  for (let p = 0, i = 0, o = 0; p < m.w * m.h; p++, i += from) {
    let n = 0;
    for (let c = 0; c < from; c++) {
      const v = x[i + c]!;
      if (v !== 0) {
        places[n] = c;
        values[n++] = v;
      }
    }
    for (let r = 0; r < whole; r += 4) {
      let s0 = b[r]!;
      let s1 = b[r + 1]!;
      let s2 = b[r + 2]!;
      let s3 = b[r + 3]!;
      const block = r * from;
      for (let j = 0; j < n; j++) {
        const k = block + (places[j]! << 2);
        const v = values[j]!;
        s0 += v * w[k]!;
        s1 += v * w[k + 1]!;
        s2 += v * w[k + 2]!;
        s3 += v * w[k + 3]!;
      }
      out[o] = s0;
      out[o + 1] = s1;
      out[o + 2] = s2;
      out[o + 3] = s3;
      o += 4;
    }
    const left = to - whole;
    for (let r = 0; r < left; r++) {
      let sum = b[whole + r]!;
      for (let j = 0; j < n; j++) sum += values[j]! * w[whole * from + places[j]! * left + r]!;
      out[o++] = sum;
    }
  }
}

/** Every number together with the same number of the eight pixels around it. */
function spread(m: Map, { w, b, n }: Depth, out: Float32Array, positive: boolean): void {
  const { data } = m;
  const row = m.w * n;
  for (let y = 0, o = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      const at = y * row + x * n;
      if (y > 0 && x > 0 && y < m.h - 1 && x < m.w - 1) {
        const up = at - row;
        const down = at + row;
        for (let c = 0; c < n; c++, o++) {
          const sum = b[c]!
            + data[up - n + c]! * w[c]! + data[up + c]! * w[n + c]! + data[up + n + c]! * w[2 * n + c]!
            + data[at - n + c]! * w[3 * n + c]! + data[at + c]! * w[4 * n + c]! + data[at + n + c]! * w[5 * n + c]!
            + data[down - n + c]! * w[6 * n + c]! + data[down + c]! * w[7 * n + c]! + data[down + n + c]! * w[8 * n + c]!;
          out[o] = positive && sum < 0 ? 0 : sum;
        }
        continue;
      }
      for (let c = 0; c < n; c++, o++) {
        let sum = b[c]!;
        for (let k = 0; k < 9; k++) {
          const py = y + ((k / 3) | 0) - 1;
          const px = x + (k % 3) - 1;
          if (py >= 0 && px >= 0 && py < m.h && px < m.w) sum += data[py * row + px * n + c]! * w[k * n + c]!;
        }
        out[o] = positive && sum < 0 ? 0 : sum;
      }
    }
  }
}

/** The network points at one face from several places. The surest one stays. */
function apart(faces: Face[]): Face[] {
  const kept: Face[] = [];
  for (const f of faces.sort((a, b) => b.score - a.score)) {
    const twice = kept.some((k) => {
      const w = Math.min(f.x + f.w, k.x + k.w) - Math.max(f.x, k.x);
      const h = Math.min(f.y + f.h, k.y + k.h) - Math.max(f.y, k.y);
      const both = Math.max(0, w) * Math.max(0, h);
      return both / (f.w * f.h + k.w * k.h - both) > OVERLAP;
    });
    if (!twice) kept.push(f);
  }
  return kept;
}
