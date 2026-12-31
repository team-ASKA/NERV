/**
 * Mouth: turns a VisemeFrame into ARKit mouth channels. Two inputs, one output shape:
 *  - neural frames (52 raw ARKit values): per-channel calibration for this rig, then smoothing;
 *  - viseme frames (15 Oculus weights): a hand mapping to jaw, lips and teeth.
 * Then a swallow now and then while quiet, and a rate limiter as a safety net.
 */
import { ARKIT, VISEME_INDEX as V, clamp01, type VisemeFrame } from '../types.js';

export interface MouthOptions {
  /** Jaw ceiling for the viseme path. Splat lips smear past ~0.45. Default 0.42. */
  jawMax?: number;
  /** Steepness of the viseme path's jaw curve. Default 3.5. */
  jawGain?: number;
}

// Calibration of the raw Wav2ARKit channels for this rig, measured on 24 kHz TTS speech:
// jawOpen peaks ~0.15 (mean 0.06); mouthLowerDown rides at ~0.27 the whole time, which is what
// smears the lower lip; funnel is near zero. Value below `floor` is closed; `floor + range` is a
// full vowel and maps to `ceil`. Unlisted channels pass through.
const CAL: Record<string, { floor: number; range: number; ceil: number }> = {
  jawOpen:            { floor: 0.03, range: 0.10, ceil: 0.50 },
  mouthLowerDownLeft: { floor: 0.22, range: 0.30, ceil: 0.15 },
  mouthLowerDownRight:{ floor: 0.22, range: 0.30, ceil: 0.15 },
  mouthUpperUpLeft:   { floor: 0.10, range: 0.18, ceil: 0.20 },
  mouthUpperUpRight:  { floor: 0.10, range: 0.18, ceil: 0.20 },
  mouthPucker:        { floor: 0.03, range: 0.10, ceil: 0.40 },
  mouthFunnel:        { floor: 0.00, range: 0.02, ceil: 0.30 },
  mouthStretchLeft:   { floor: 0.03, range: 0.09, ceil: 0.35 },
  mouthStretchRight:  { floor: 0.03, range: 0.09, ceil: 0.35 },
  mouthSmileLeft:     { floor: 0.00, range: 0.30, ceil: 0.45 },
  mouthSmileRight:    { floor: 0.00, range: 0.30, ceil: 0.45 },
  mouthDimpleLeft:    { floor: 0.02, range: 0.10, ceil: 0.25 },
  mouthDimpleRight:   { floor: 0.02, range: 0.10, ceil: 0.25 },
  mouthClose:         { floor: 0.02, range: 0.07, ceil: 0.30 },
  mouthPressLeft:     { floor: 0.02, range: 0.07, ceil: 0.30 },
  mouthPressRight:    { floor: 0.02, range: 0.07, ceil: 0.30 },
  mouthRollLower:     { floor: 0.02, range: 0.10, ceil: 0.30 },
  mouthRollUpper:     { floor: 0.02, range: 0.10, ceil: 0.30 },
  mouthShrugLower:    { floor: 0.05, range: 0.20, ceil: 0.15 },
  mouthShrugUpper:    { floor: 0.05, range: 0.20, ceil: 0.15 },
};
const EYE_CHANNELS = ARKIT.filter((n) => n.startsWith('eye'));
const UPPER_FACE = ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'browDownLeft', 'browDownRight', 'cheekSquintLeft', 'cheekSquintRight', 'noseSneerLeft', 'noseSneerRight'];
const LIMITED = ARKIT.filter((n) => n.startsWith('mouth') || n.startsWith('jaw') || n === 'tongueOut');

export class Mouth {
  /** NERV: off. */
  swallows = false;
  /** NERV: how loud the voice is, eased, so that the lips rest between words instead of holding the last shape. */
  private voice = 0;
  /** Multiplier on the mouth's range. 1 = calibrated default. */
  scale = 1;
  /** The neural model's brow and cheek output from the latest frame, for the eyes to blend in. */
  readonly modelFace: Record<string, number> = {};
  /** How many channel-frames the safety limiter had to clamp. The scorer watches this. */
  limiterHits = 0;
  private smoothed = new Float32Array(ARKIT.length);
  private jaw = 0;
  private swallowAt = 12;
  private swallowPhase = -1;
  private readonly jawMax: number;
  private readonly jawGain: number;

  constructor(opts: MouthOptions = {}) {
    this.jawMax = opts.jawMax ?? 0.54;
    this.jawGain = opts.jawGain ?? 3.8;
  }

  /** Writes mouth channels into `w`. `quiet` = speech envelope below 0.3, for the swallow. */
  apply(w: Record<string, number>, v: VisemeFrame, dt: number, t: number, quiet: boolean, thinking: boolean): void {
    if (v.arkit) this.fromNeural(w, v.arkit, dt);
    else this.fromVisemes(w, v, dt);
    // NERV: no swallowing and no pressed lips while thinking. On heads made from a photo both look like a twitch.
    if (this.swallows) this.swallow(w, dt, t, quiet);
    if (thinking && this.swallows) { w.mouthPressLeft = Math.max(w.mouthPressLeft, 0.12); w.mouthPressRight = Math.max(w.mouthPressRight, 0.12); w.mouthPucker = Math.max(w.mouthPucker, 0.08); }
  }

  /**
   * Applied last: every mouth channel follows its target on a critically damped spring, so each move
   * has a soft start and a soft stop (a slew limiter moved at full speed then stopped dead, which the
   * eye reads as a snap). omega 40 rad/s settles a step in ~120 ms (28 was tried: no gain on the 20 s pixel grade, less lip definition). A hard cap of
   * 0.12 per frame remains as the safety net and is what `limiterHits` counts.
   */
  limit(w: Record<string, number>, dt: number): void {
    // NERV: exact critically damped spring so lip motion is stable at any frame rate (10–144 fps)
    // and crisp enough to land every syllable peak and bilabial closure cleanly.
    const omega = 44, cap = 10.0 * dt, fade = Math.exp(-omega * dt);
    for (const n of LIMITED) {
      const target = w[n] ?? 0;
      const st = this.spring[n] ?? (this.spring[n] = { x: target, v: 0 });
      const off = st.x - target, pull = st.v + omega * off;
      let step = target + (off + pull * dt) * fade - st.x;
      st.v = (pull - omega * (off + pull * dt)) * fade;
      if (Math.abs(step) > cap) { step = Math.sign(step) * cap; st.v = step / dt; this.limiterHits++; }
      st.x += step;
      w[n] = clamp01(st.x);
    }
  }
  private spring: Record<string, { x: number; v: number }> = {};

  private fromNeural(w: Record<string, number>, a: Float32Array, dt: number): void {
    // Calibrate each channel, then a symmetric one-pole smooth at lip bandwidth (~45 ms), so the
    // limiter below is a safety net rather than the thing doing the smoothing.
    const k = 1 - Math.exp(-22 * dt);
    for (let i = 0; i < ARKIT.length; i++) {
      const n = ARKIT[i], cal = CAL[n];
      let x = a[i];
      if (cal) x = Math.min(0.6, cal.ceil * this.scale) * clamp01((x - cal.floor) / cal.range);
      this.smoothed[i] += (x - this.smoothed[i]) * k;
      w[n] = this.smoothed[i];
    }
    for (const n of EYE_CHANNELS) w[n] = 0;
    for (const n of UPPER_FACE) this.modelFace[n] = w[n];
    w.mouthSmileLeft = Math.max(w.mouthSmileLeft, 0.15); w.mouthSmileRight = Math.max(w.mouthSmileRight, 0.15);
  }

  /** The viseme path's intermediate shapes, lightly smoothed before the final spring. */
  private vis = { aa: 0, E: 0, I: 0, O: 0, U: 0, cons: 0, shut: 0, teeth: 0, PP: 0, FF: 0, RR: 0, CH: 0, SS: 0, TH: 0, narrow: 0 };

  private fromVisemes(w: Record<string, number>, v: VisemeFrame, dt: number): void {
    const s = v.visemes, sm = this.vis, f = 1 - Math.exp(-30 * dt);
    // Single clean voice presence envelope: fast attack on speech onset, crisp release on word pauses.
    const voiceTarget = v.speaking && v.energy > 0.015 ? clamp01(0.32 + 0.95 * Math.pow(v.energy, 0.72)) : 0;
    this.voice += (voiceTarget - this.voice) * (1 - Math.exp(-(voiceTarget > this.voice ? 26 : 18) * dt));
    const loud = this.voice, k = this.scale * loud;
    const ease = (key: keyof typeof sm, target: number) => { sm[key] += (target - sm[key]) * f; return sm[key]; };

    const aa = ease('aa', s[V.aa]), E = ease('E', s[V.E]), I = ease('I', s[V.I]), O = ease('O', s[V.O]), U = ease('U', s[V.U]);
    const cons = ease('cons', Math.max(s[V.TH], s[V.DD], s[V.kk], s[V.CH], s[V.SS], s[V.nn], s[V.RR]));
    const PP = ease('PP', s[V.PP]), FF = ease('FF', s[V.FF]), RR = ease('RR', s[V.RR]), CH = ease('CH', s[V.CH]), SS = ease('SS', s[V.SS]), TH = ease('TH', s[V.TH]);
    const shut = ease('shut', clamp01(1.15 * s[V.PP] + 0.95 * s[V.FF]));
    const teeth = ease('teeth', Math.max(s[V.SS], s[V.FF], s[V.TH], s[V.DD], s[V.nn], s[V.CH]));
    // Only true narrow/closing consonants dampen jaw opening; soft consonant tails no longer crush open vowels.
    const narrow = ease('narrow', clamp01(0.55 * s[V.SS] + 0.45 * s[V.CH] + 0.35 * s[V.TH] + 0.2 * (s[V.DD] + s[V.nn] + s[V.kk])));

    const vowelOpen = aa + 0.82 * O + 0.65 * E + 0.42 * I + 0.38 * U + 0.18 * RR + 0.14 * cons;
    const open = clamp01(vowelOpen * (1 - 0.92 * shut) * (1 - 0.42 * narrow));
    const jawTarget = Math.min(0.62, this.jawMax * k) * (1 - Math.exp(-this.jawGain * open)) * (0.65 + 0.35 * v.energy);
    this.jaw += (jawTarget - this.jaw) * (1 - Math.exp(-32 * dt));
    w.jawOpen = this.jaw + 0.015;

    const round = clamp01(1.15 * U + 0.95 * O + 0.55 * RR + 0.45 * CH);
    w.mouthFunnel = clamp01(0.68 * round * k);
    w.mouthPucker = clamp01((0.76 * U + 0.34 * O + 0.2 * RR) * k);

    const wide = clamp01(1.0 * I + 0.85 * E + 0.45 * SS);
    w.mouthStretchLeft = w.mouthStretchRight = clamp01((0.36 * wide + 0.18 * open) * k);
    w.mouthSmileLeft = w.mouthSmileRight = clamp01(0.18 * (1 - 0.65 * loud) + 0.22 * wide * (1 - round) * loud);
    w.mouthDimpleLeft = w.mouthDimpleRight = clamp01(0.12 * wide * loud);

    // Expressive lip parting on open vowels and sibilants/fricatives, capped below splat smear threshold.
    w.mouthUpperUpLeft = w.mouthUpperUpRight = clamp01((0.24 * teeth + 0.16 * E + 0.10 * aa) * loud * (1 - 0.7 * PP));
    w.mouthLowerDownLeft = w.mouthLowerDownRight = clamp01((0.20 * aa + 0.16 * O + 0.14 * E + 0.14 * teeth) * loud * (1 - 0.85 * shut));

    // Crisp bilabial (P/B/M) and labiodental (F/V) lip contact without folding the splat mesh.
    w.mouthPressLeft = w.mouthPressRight = clamp01(0.24 * PP * loud + 0.14 * FF * loud);
    w.mouthClose = clamp01(0.34 * PP * loud);
    w.mouthRollLower = clamp01((0.28 * FF + 0.10 * PP) * loud);
    w.mouthRollUpper = clamp01((0.14 * FF + 0.08 * PP) * loud);
    w.mouthShrugLower = clamp01((0.12 * TH + 0.10 * U) * loud);
    w.mouthShrugUpper = clamp01(0.08 * TH * loud);
  }

  /** A swallow every 15–30 s while quiet: lips press, jaw tucks, then release. */
  private swallow(w: Record<string, number>, dt: number, t: number, quiet: boolean): void {
    if (this.swallowPhase < 0 && t >= this.swallowAt && quiet) this.swallowPhase = 0;
    if (this.swallowPhase < 0) return;
    this.swallowPhase += dt;
    const p = this.swallowPhase, env = p < 0.25 ? p / 0.25 : p < 0.7 ? 1 - (p - 0.25) / 0.45 : 0;
    w.mouthPressLeft = Math.max(w.mouthPressLeft ?? 0, 0.25 * env); w.mouthPressRight = Math.max(w.mouthPressRight ?? 0, 0.25 * env);
    w.mouthRollLower = Math.max(w.mouthRollLower ?? 0, 0.15 * env); w.jawForward = 0.08 * env;
    if (p >= 0.7) { this.swallowPhase = -1; this.swallowAt = t + 15 + Math.random() * 15; }
  }
}
