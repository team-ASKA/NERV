/**
 * Head motion, in radians, three layers summed per frame:
 *  1. attention: a calm frontal target followed by an exact critically damped spring;
 *  2. beats: gentle bounded impulses (speech stresses, listening nods) on a stiff exact spring;
 *  3. breath, sway and micro-noise: slow, tiny, never still.
 * Spread over the neck chain when the rig has one, and strictly clamped so a splat head can never
 * whip, accumulate velocity while skipped, or rotate past safe portrait bounds.
 */
import type { HeadState } from '../types.js';

export interface Viewer { present: boolean; x: number; y: number; near: number; facing: number; smile: number; browUp: number; talking: boolean; absentFor: number }
export type Pose = Record<string, [number, number, number]>;

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);

/** Exact analytical critically damped spring — unconditionally stable at any frame rate or dt spike. */
const spring = (x: number, v: number, target: number, omega: number, dt: number): [number, number] => {
  const safeDt = clamp(dt, 0.0005, 0.1);
  const off = x - target;
  const pull = v + omega * off;
  const fade = Math.exp(-omega * safeDt);
  return [
    target + (off + pull * safeDt) * fade,
    (pull - omega * (off + pull * safeDt)) * fade,
  ];
};

// Hard portrait safety bounds (radians). Single-image Gaussian splat heads stay seamless inside these limits.
const MIN_PITCH = -5.5 * DEG;
const MAX_PITCH = 6.5 * DEG;
const MAX_YAW = 6.5 * DEG;
const MAX_ROLL = 3.5 * DEG;

export class Head {
  /** Total yaw, pitch and roll computed on the latest step; eyes read yaw/pitch for eye contact. */
  yaw = 0;
  pitch = 0;
  roll = 0;
  lastPose: Pose | null = null;
  private h = { pitch: 0, yaw: 0, roll: 0, vp: 0, vy: 0, vr: 0, tp: 0, ty: 0, tr: 0, nextShiftAt: 2 };
  private beat = { pitch: 0, yaw: 0, roll: 0, vp: 0, vy: 0, vr: 0 };
  private nodNextAt = 2.6;
  private pendingNodAt = -1;
  private lastBeatAt = -10;
  private lastStepT = -1;
  private speechLean = 0;
  private prevState: HeadState = 'idle';
  private listenTilt = 1;
  private readonly phase = Array.from({ length: 8 }, () => Math.random() * Math.PI * 2);
  /** Hook the eyes in so a glance moves them first. */
  onGlance: ((x: number, y: number, t: number) => void) | null = null;

  /**
   * A stressed syllable: subtle, grounded emphasis nod with minimal yaw and zero roll whip.
   * Beat state is in degrees and driven by an exact critically damped spring (peak ≈ v0 / (e * omega)).
   */
  speechBeat(t: number): void {
    if (t - this.lastBeatAt < 0.65) return;
    this.lastBeatAt = t;
    this.beat.vp = clamp(this.beat.vp + 11 + Math.random() * 5, -20, 22);
    this.beat.vy = clamp(this.beat.vy + (Math.random() - 0.5) * 8, -12, 12);
  }
  /** Gentle lift as they draw breath to speak. */
  breath(): void {
    this.beat.vp = clamp(this.beat.vp - 9, -18, 18);
  }
  /** A calm, attentive nod, optionally doubled on the animation clock. */
  nod(t: number, double = true): void {
    this.beat.vp = clamp(this.beat.vp + 22 + Math.random() * 6, -24, 32);
    if (double) this.pendingNodAt = t + 0.30;
  }

  /** Advance head motion on the main animation clock so skipped renders never pile up velocity. */
  step(dt: number, t: number, st: HeadState, viewer: Viewer | null, contactMix: number, speechEnv: number, activeListening = false): void {
    const safeDt = clamp(dt, 0.0005, 0.1);
    this.lastStepT = t;
    const ph = this.phase, h = this.h;

    // Posture per state: calm frontal portrait envelope.
    let baseP = 0, baseY = 0, baseR = 0, spread = 2.6 - 1.0 * contactMix, shiftEvery = 5.2;
    if (st === 'listening') {
      baseP = (activeListening ? 1.8 : 1.2) * DEG;
      baseR = (activeListening ? 1.4 : 1.0) * this.listenTilt * DEG;
      spread = activeListening ? 1.6 : 1.4;
      shiftEvery = 5.5;
    }
    if (st === 'thinking') {
      baseP = -1.4 * DEG;
      baseY = 2.2 * DEG;
      baseR = 1.5 * DEG;
      spread = 2.0;
      shiftEvery = 4.5;
    }
    if (st === 'speaking' || speechEnv > 0.5) {
      baseP = 0.4 * DEG;
      spread = 2.2;
      shiftEvery = 3.8;
    }

    if (st !== this.prevState) {
      this.prevState = st;
      h.nextShiftAt = t + 0.25;
      if (st === 'listening') {
        this.listenTilt = Math.random() < 0.5 ? -1 : 1;
        this.nodNextAt = t + (activeListening ? 0.7 + Math.random() * 0.8 : 1.5 + Math.random() * 1.5);
      }
    }

    if (t >= h.nextShiftAt) {
      h.tp = clamp(baseP + (Math.random() - 0.5) * spread * 0.5 * DEG, -3.5 * DEG, 4.0 * DEG);
      h.ty = clamp(baseY + (Math.random() - 0.5) * spread * DEG, -4.5 * DEG, 4.5 * DEG);
      h.tr = clamp(baseR + (Math.random() - 0.5) * spread * 0.45 * DEG, -2.4 * DEG, 2.4 * DEG);
      h.nextShiftAt = t + shiftEvery * (0.7 + Math.random() * 0.7);
      // Idle: an occasional gentle glance to one side. The eyes go first; the head follows softly.
      if ((st === 'idle' || st === 'active') && Math.random() < 0.16 && contactMix < 0.5) {
        const side = Math.random() < 0.5 ? -1 : 1;
        h.ty = clamp(h.ty + side * (2.2 + Math.random() * 1.4) * DEG, -4.5 * DEG, 4.5 * DEG);
        h.tr = clamp(h.tr - side * 0.8 * DEG, -2.4 * DEG, 2.4 * DEG);
        this.onGlance?.(side * 0.28, (Math.random() - 0.3) * 0.12, t);
      }
    }

    [h.pitch, h.vp] = spring(h.pitch, h.vp, h.tp, 1.8, safeDt);
    [h.yaw, h.vy] = spring(h.yaw, h.vy, h.ty, 1.6, safeDt);
    [h.roll, h.vr] = spring(h.roll, h.vr, h.tr, 1.5, safeDt);

    // Beats: smooth exact critically damped spring back to zero; listening adds gentle affirmative nods.
    const b = this.beat;
    if (this.pendingNodAt > 0 && t >= this.pendingNodAt) {
      this.pendingNodAt = -1;
      b.vp = clamp(b.vp + 15 + Math.random() * 4, -24, 32);
    }
    if (st === 'listening' && t >= this.nodNextAt) {
      this.nod(t, activeListening || Math.random() < 0.45);
      this.nodNextAt = t + (activeListening ? 2.4 + Math.random() * 2.4 : 3.6 + Math.random() * 3.6);
    }
    [b.pitch, b.vp] = spring(b.pitch, b.vp, 0, 5.2, safeDt);
    [b.yaw, b.vy] = spring(b.yaw, b.vy, 0, 4.8, safeDt);
    [b.roll, b.vr] = spring(b.roll, b.vr, 0, 4.8, safeDt);
    b.pitch = clamp(b.pitch, -3.0, 3.5);
    b.yaw = clamp(b.yaw, -2.5, 2.5);
    b.roll = clamp(b.roll, -1.5, 1.5);

    // Breath (14–20/min), slow weight-shift sway, micro-noise, and a gentle speech lean.
    const bpm = 14 + 5 * speechEnv;
    const breathe = (0.5 - 0.5 * Math.cos(t * 2 * Math.PI * bpm / 60 + ph[0])) * -0.45 * DEG;
    const swayY = Math.sin(t * 2 * Math.PI * 0.065 + ph[5]) * 1.1 * DEG;
    const swayR = Math.sin(t * 2 * Math.PI * 0.048 + ph[6]) * 0.7 * DEG;
    const nP = (Math.sin(t * 0.9 + ph[1]) + Math.sin(t * 1.7 + ph[2]) * 0.5) * 0.16 * DEG;
    const nY = (Math.sin(t * 0.7 + ph[3]) + Math.sin(t * 1.3 + ph[4]) * 0.5) * 0.18 * DEG;
    const nR = Math.sin(t * 0.5 + ph[5]) * 0.14 * DEG;
    this.speechLean += (speechEnv * 0.5 * DEG - this.speechLean) * (1 - Math.exp(-2.2 * safeDt));

    // Follow the viewer softly, fading in with eye contact.
    const vx = viewer ? clamp(viewer.x * 14, -5, 5) * DEG * contactMix : 0;
    const vy = viewer ? clamp(viewer.y * 8, -3, 3) * DEG * contactMix : 0;

    this.pitch = clamp(h.pitch + b.pitch * DEG + breathe + nP + this.speechLean + vy, MIN_PITCH, MAX_PITCH);
    this.yaw = clamp(h.yaw + b.yaw * DEG + nY * (1 + 0.4 * speechEnv) + swayY + vx, -MAX_YAW, MAX_YAW);
    this.roll = clamp(h.roll + b.roll * DEG + nR + swayR, -MAX_ROLL, MAX_ROLL);
  }

  /** Distribute the latest bounded head orientation along the neck bone chain. */
  distribute(bones: string[]): Pose {
    const n = bones.length;
    const share = n === 1 ? [1] : n === 2 ? [0.4, 0.6] : n === 3 ? [0.25, 0.3, 0.45] : [0.2, 0.25, 0.25, 0.3];
    const out: Pose = {};
    bones.forEach((bone, i) => {
      const k = share[i] ?? 0;
      out[bone] = [this.pitch * k, this.yaw * k, this.roll * k];
    });
    this.lastPose = out;
    return out;
  }

  pose(bones: string[], dt: number, t: number, st: HeadState, viewer: Viewer | null, contactMix: number, speechEnv: number, _jaw: number, activeListening = false): Pose {
    if (t !== this.lastStepT) this.step(dt, t, st, viewer, contactMix, speechEnv, activeListening);
    return this.distribute(bones);
  }
}
