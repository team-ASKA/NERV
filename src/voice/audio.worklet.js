/**
 * What runs on the browser's audio thread: "nerv-ears" turns the microphone
 * into 16 kHz frames, "nerv-mouth" plays the interviewer.
 *
 * Plain JavaScript in a single file, because browsers load it as it is. The
 * audio context keeps the device's own rate and the conversion happens here:
 * contexts at other rates still misbehave in some browsers once a microphone
 * is open.
 */

const HEAR_RATE = 16000;
const SPEAK_RATE = 24000;
/** 32 ms, what the speech detector takes at a time. */
const FRAME = 512;

/** Changes the sample rate with a short windowed sinc, so nothing folds back as noise. */
export class Resampler {
  constructor(from, to) {
    this.step = from / to;
    this.same = from === to;
    const cut = Math.min(1, to / from) * 0.94;
    this.half = Math.ceil(8 / cut);
    this.phases = 128;
    const taps = this.half * 2;
    this.table = new Float32Array((this.phases + 1) * taps);
    for (let p = 0; p <= this.phases; p++) {
      let sum = 0;
      for (let j = 0; j < taps; j++) {
        const x = j - this.half + 1 - p / this.phases;
        const w = Math.abs(x) >= this.half ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * x) / this.half) + 0.08 * Math.cos((2 * Math.PI * x) / this.half);
        const s = x === 0 ? 1 : Math.sin(Math.PI * cut * x) / (Math.PI * cut * x);
        this.table[p * taps + j] = s * w;
        sum += s * w;
      }
      for (let j = 0; j < taps; j++) this.table[p * taps + j] /= sum;
    }
    this.buf = new Float32Array(8192);
    this.reset();
  }

  reset() {
    this.buf.fill(0);
    // Silence before the first sample, so that it already has neighbours.
    this.len = this.half;
    this.at = this.half;
  }

  /** The most samples `run` can write for this many put in. */
  room(n) {
    return Math.ceil(n / this.step) + 2;
  }

  /** Converts `input` and writes to `out`. Returns how many samples were written. */
  run(input, out) {
    if (this.same) {
      out.set(input);
      return input.length;
    }
    const { half, step, phases, table } = this;
    const taps = half * 2;
    if (this.len + input.length > this.buf.length) {
      const bigger = new Float32Array((this.len + input.length) * 2);
      bigger.set(this.buf.subarray(0, this.len));
      this.buf = bigger;
    }
    const buf = this.buf;
    buf.set(input, this.len);
    this.len += input.length;
    let n = 0;
    while (Math.floor(this.at) + half < this.len) {
      const whole = Math.floor(this.at);
      let t = Math.round((this.at - whole) * phases) * taps;
      let sum = 0;
      for (let i = whole - half + 1, e = i + taps; i < e; i++) sum += buf[i] * table[t++];
      out[n++] = sum;
      this.at += step;
    }
    const used = Math.floor(this.at) - half;
    if (used > 0) {
      buf.copyWithin(0, used, this.len);
      this.len -= used;
      this.at -= used;
    }
    return n;
  }
}

/** Nothing here when a test loads the file outside a browser. */
const Processor = globalThis.AudioWorkletProcessor ?? class {};
const NOTHING = new Float32Array(128);

/** The microphone, as frames for the listener. The page hands them on. */
export class Ears extends Processor {
  constructor() {
    super();
    this.down = new Resampler(sampleRate, HEAR_RATE);
    this.out = new Float32Array(this.down.room(4096));
    this.frame = new Float32Array(FRAME);
    this.n = 0;
    this.on = true;
    this.port.onmessage = () => {
      this.on = false;
    };
  }

  process(inputs) {
    if (!this.on) return false;
    // A microphone that has been taken away sends no channels. Time still passes.
    const channels = inputs[0];
    let input = channels[0] ?? NOTHING;
    if (channels.length > 1) {
      input = input.slice();
      for (let i = 0; i < input.length; i++) input[i] = (input[i] + channels[1][i]) / 2;
    }
    const got = this.down.run(input, this.out);
    for (let i = 0; i < got; ) {
      const n = Math.min(FRAME - this.n, got - i);
      this.frame.set(this.out.subarray(i, i + n), this.n);
      this.n += n;
      i += n;
      if (this.n === FRAME) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(FRAME);
        this.n = 0;
      }
    }
    return true;
  }
}

/** Samples converted at a time: 20 ms. */
const SLICE = SPEAK_RATE / 50;
/** How long an utterance can still be started over: a little more than the student may take the floor back in. */
const RETAKE = SPEAK_RATE * 1.5;

/**
 * The interviewer's voice. Utterances play in order. One can be held and, when
 * it was only a cough, started again from its beginning; or dropped. A mark in
 * between is reported when it is reached: from there somebody else speaks.
 */
export class Mouth extends Processor {
  constructor() {
    super();
    this.up = new Resampler(SPEAK_RATE, sampleRate);
    this.slice = new Float32Array(SLICE);
    this.ready = new Float32Array(this.up.room(SLICE));
    this.from = 0;
    this.to = 0;
    this.queue = [];
    this.gain = 1;
    this.fade = 1 / (sampleRate * 0.005);
    this.tail = 0;
    this.dying = null;
    this.on = true;
    this.port.onmessage = (e) => this.told(e.data);
  }

  told(m) {
    if (m.t === 'begin') {
      this.queue.push({ id: m.id, parts: [], part: 0, offset: 0, taken: 0, have: 0, ended: false, started: false, held: Boolean(m.held), dry: false });
      return;
    }
    if (m.t === 'clear') {
      this.queue = [];
      this.empty();
      return;
    }
    if (m.t === 'close') {
      this.on = false;
      return;
    }
    const u = this.queue.find((x) => x.id === m.id);
    if (!u) return;
    if (m.t === 'pcm') {
      u.parts.push(m.pcm);
      u.have += m.pcm.length;
    } else if (m.t === 'aloud') u.parts.push({ key: m.key, told: false });
    else if (m.t === 'mark') u.parts.push({ key: m.key, mark: true });
    else if (m.t === 'said') {
      const p = u.parts[u.part];
      if (p && p.key === m.key) u.part += 1;
    } else if (m.t === 'end') u.ended = true;
    else if (m.t === 'hold') u.held = true;
    else if (m.t === 'resume') this.again(u);
    else if (m.t === 'drop') {
      const front = this.queue[0] === u;
      this.queue = this.queue.filter((x) => x !== u);
      if (front) this.empty();
    }
  }

  /** From the beginning while it is all still here, otherwise from where it stopped. */
  again(u) {
    if (!u.held) return;
    u.held = false;
    if (u.taken > RETAKE || this.queue[0] !== u) return;
    u.part = 0;
    u.offset = 0;
    u.taken = 0;
    for (const p of u.parts) if (p.key !== undefined && !p.mark) p.told = false;
    this.empty();
    this.gain = 1;
  }

  /** Forget what was converted but not yet played. */
  empty() {
    this.from = 0;
    this.to = 0;
    this.up.reset();
  }

  /** Converts a little more of the current utterance. False when there is nothing to convert. */
  more(u) {
    let n = 0;
    while (n < SLICE) {
      const p = u.parts[u.part];
      if (!p || p.key !== undefined) break;
      const take = Math.min(SLICE - n, p.length - u.offset);
      for (let i = 0; i < take; i++) this.slice[n + i] = p[u.offset + i] / 32768;
      n += take;
      u.offset += take;
      u.taken += take;
      if (u.offset === p.length) {
        u.part += 1;
        u.offset = 0;
        if (u.taken > RETAKE) {
          u.parts.splice(0, u.part);
          u.part = 0;
        }
      }
    }
    if (!n) return false;
    this.from = 0;
    this.to = this.up.run(this.slice.subarray(0, n), this.ready);
    return true;
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    let i = 0;
    while (i < out.length) {
      const u = this.queue[0];
      if (!u || (u.held && (this.gain <= 0 || !u.started))) break;
      if (this.from === this.to) {
        // After running dry, wait for a little to collect instead of stuttering.
        if (u.dry && !u.ended && u.have - u.taken < SPEAK_RATE * 0.12) break;
        if (!this.more(u)) {
          const p = u.parts[u.part];
          if (p) {
            if (p.mark && !u.held) {
              this.port.postMessage({ t: 'mark', id: u.id, key: p.key });
              u.part += 1;
              continue;
            }
            if (!p.mark && !p.told && !u.held) {
              p.told = true;
              this.port.postMessage({ t: 'aloud', id: u.id, key: p.key });
            }
          } else if (u.ended) {
            this.port.postMessage({ t: 'played', id: u.id });
            this.queue.shift();
            this.empty();
            this.gain = 1;
            continue;
          } else if (u.started && !u.dry) {
            u.dry = true;
            this.port.postMessage({ t: 'dry', id: u.id });
          }
          break;
        }
        u.dry = false;
        if (this.from === this.to) continue;
      }
      if (!u.started) {
        u.started = true;
        this.port.postMessage({ t: 'first', id: u.id });
      }
      const goal = u.held ? 0 : 1;
      while (i < out.length && this.from < this.to) {
        if (this.gain !== goal) this.gain = goal ? Math.min(1, this.gain + this.fade) : Math.max(0, this.gain - this.fade);
        if (u.held && this.gain <= 0) break;
        this.tail = this.ready[this.from++] * this.gain;
        out[i++] = this.tail;
      }
    }
    // Whatever stopped the sound, let the last sample die away instead of clicking.
    for (; i < out.length; i++) {
      this.tail *= 0.96;
      out[i] = this.tail;
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return this.on;
  }
}

if (typeof globalThis.registerProcessor === 'function') {
  registerProcessor('nerv-ears', Ears);
  registerProcessor('nerv-mouth', Mouth);
}
