/**
 * Tells speech from everything else, 31 times a second.
 *
 * This is the Silero VAD v5 network (MIT licence, github.com/snakers4/silero-vad)
 * written out in plain code: a short Fourier transform, four small convolutions
 * and one LSTM cell. The usual way to run it downloads an 11 MB WebAssembly
 * runtime first; this needs half a megabyte and starts at once on any phone.
 *
 * The weights in silero-v5.f16.bin are the network's own 16 kHz weights as half
 * precision floats, in the order they are read below. silero.test.ts checks the
 * result against numbers from the original runtime.
 */

/** Samples in one step: 32 ms at 16 kHz. */
export const FRAME = 512;
const CONTEXT = 64;
const FFT = 256;
const HOP = 128;
const BINS = FFT / 2 + 1;
const FRAMES = 4;
const HIDDEN = 128;

/** Half precision to ordinary floats. Browsers cannot all do this yet. */
export function unpackHalf(raw: ArrayBuffer): Float32Array {
  const src = new Uint16Array(raw);
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const h = src[i]!;
    const sign = h & 0x8000 ? -1 : 1;
    const e = (h >> 10) & 31;
    const m = h & 1023;
    out[i] = sign * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
  }
  return out;
}

interface Conv {
  weight: Float32Array;
  bias: Float32Array;
  from: number;
  to: number;
  stride: number;
}

export class SpeechDetector {
  private readonly convs: Conv[];
  private readonly ih: Float32Array;
  private readonly hh: Float32Array;
  private readonly gateBias: Float32Array;
  private readonly last: Float32Array;
  private readonly lastBias: number;

  private readonly window = new Float32Array(FFT);
  private readonly cos = new Float32Array(FFT / 2);
  private readonly sin = new Float32Array(FFT / 2);
  private readonly swap = new Uint8Array(FFT);

  private readonly input = new Float32Array(CONTEXT + FRAME + CONTEXT);
  private readonly re = new Float32Array(FFT);
  private readonly im = new Float32Array(FFT);
  private readonly spectrum = new Float32Array(BINS * FRAMES);
  private h = new Float32Array(HIDDEN);
  private c = new Float32Array(HIDDEN);
  private readonly gates = new Float32Array(HIDDEN * 4);

  constructor(weights: Float32Array) {
    let at = 0;
    const take = (n: number) => weights.subarray(at, (at += n));
    const conv = (from: number, to: number, stride: number): Conv => ({ weight: take(to * from * 3), bias: take(to), from, to, stride });
    this.convs = [conv(BINS, 128, 1), conv(128, 64, 2), conv(64, 64, 2), conv(64, 128, 1)];
    this.ih = take(HIDDEN * 4 * HIDDEN);
    this.hh = take(HIDDEN * 4 * HIDDEN);
    this.gateBias = take(HIDDEN * 4);
    this.last = take(HIDDEN);
    this.lastBias = take(1)[0]!;
    if (at !== weights.length) throw new Error('The speech detector file is damaged.');

    for (let i = 0; i < FFT; i++) {
      this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT);
      let r = 0;
      for (let b = 0; b < 8; b++) if (i & (1 << b)) r |= 128 >> b;
      this.swap[i] = r;
    }
    for (let i = 0; i < FFT / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / FFT);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / FFT);
    }
  }

  /** Forget what came before. For a new recording. */
  reset(): void {
    this.h.fill(0);
    this.c.fill(0);
    this.input.fill(0);
  }

  /** How likely it is, from 0 to 1, that these 512 samples hold speech. */
  next(samples: Float32Array): number {
    const x = this.input;
    // The end of the last step leads into this one, and its own end is mirrored.
    x.copyWithin(0, FRAME, FRAME + CONTEXT);
    x.set(samples, CONTEXT);
    const end = CONTEXT + FRAME;
    for (let i = 0; i < CONTEXT; i++) x[end + i] = x[end - 2 - i]!;

    for (let f = 0; f < FRAMES; f++) this.transform(f);
    let data = this.spectrum;
    let width = FRAMES;
    for (const c of this.convs) {
      data = convolve(c, data, width);
      width = Math.floor((width - 1) / c.stride) + 1;
    }
    this.remember(data);
    let sum = this.lastBias;
    for (let i = 0; i < HIDDEN; i++) if (this.h[i]! > 0) sum += this.last[i]! * this.h[i]!;
    return 1 / (1 + Math.exp(-sum));
  }

  /** The strength of each frequency in one window. */
  private transform(f: number): void {
    const { re, im, input, window, swap, cos, sin } = this;
    const from = f * HOP;
    for (let i = 0; i < FFT; i++) {
      re[swap[i]!] = input[from + i]! * window[i]!;
      im[i] = 0;
    }
    for (let size = 2; size <= FFT; size <<= 1) {
      const half = size >> 1;
      const step = FFT / size;
      for (let start = 0; start < FFT; start += size) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step]!;
          const wi = sin[k * step]!;
          const a = start + k;
          const b = a + half;
          const tr = re[b]! * wr - im[b]! * wi;
          const ti = re[b]! * wi + im[b]! * wr;
          re[b] = re[a]! - tr;
          im[b] = im[a]! - ti;
          re[a] = re[a]! + tr;
          im[a] = im[a]! + ti;
        }
      }
    }
    for (let b = 0; b < BINS; b++) this.spectrum[b * FRAMES + f] = Math.sqrt(re[b]! * re[b]! + im[b]! * im[b]!);
  }

  /** One LSTM step. Gates are in the order input, forget, new, output. */
  private remember(x: Float32Array): void {
    const { gates, ih, hh, gateBias } = this;
    for (let g = 0, w = 0; g < HIDDEN * 4; g++) {
      let sum = gateBias[g]!;
      for (let i = 0; i < HIDDEN; i++, w++) sum += ih[w]! * x[i]! + hh[w]! * this.h[i]!;
      gates[g] = sum;
    }
    for (let i = 0; i < HIDDEN; i++) {
      const keep = 1 / (1 + Math.exp(-gates[HIDDEN + i]!));
      const add = 1 / (1 + Math.exp(-gates[i]!));
      const c = keep * this.c[i]! + add * Math.tanh(gates[2 * HIDDEN + i]!);
      this.c[i] = c;
      this.h[i] = Math.tanh(c) / (1 + Math.exp(-gates[3 * HIDDEN + i]!));
    }
  }
}

/** Three wide, one step of padding on each side, negatives cut off. Data is laid out channel by channel. */
function convolve(c: Conv, x: Float32Array, width: number): Float32Array<ArrayBuffer> {
  const outWidth = Math.floor((width - 1) / c.stride) + 1;
  const out = new Float32Array(c.to * outWidth);
  for (let t = 0; t < outWidth; t++) {
    const mid = t * c.stride;
    const left = mid > 0;
    const right = mid + 1 < width;
    for (let o = 0; o < c.to; o++) {
      let sum = c.bias[o]!;
      let w = o * c.from * 3;
      for (let i = 0, p = mid; i < c.from; i++, p += width, w += 3) {
        if (left) sum += c.weight[w]! * x[p - 1]!;
        sum += c.weight[w + 1]! * x[p]!;
        if (right) sum += c.weight[w + 2]! * x[p + 1]!;
      }
      if (sum > 0) out[o * outWidth + t] = sum;
    }
  }
  return out;
}
