/**
 * Head motion, in radians, three layers summed per frame:
 *  1. attention: a target the head wanders to every few seconds, followed by a critically damped spring;
 *  2. beats: impulses (speech stresses, listening nods) on a stiffer spring, so they overshoot a little;
 *  3. breath, sway and micro-noise: slow, tiny, never still.
 * Spread over the neck chain when the rig has one, so a turn bends from the shoulders up.
 */
import type { HeadState } from '../types.js';

export interface Viewer { present: boolean; x: number; y: number; near: number; facing: number; smile: number; browUp: number; talking: boolean; absentFor: number }
export type Pose = Record<string, [number, number, number]>;

const DEG = Math.PI / 180;
const spring = (x: number, v: number, target: number, omega: number, dt: number): [number, number] => {
  const a = omega * omega * (target - x) - 2 * omega * v;
  v += a * dt; x += v * dt; return [x, v];
};

export class Head {
  /** Total yaw and pitch applied last frame; the eyes subtract them for eye contact. */
  yaw = 0;
  pitch = 0;
  lastPose: Pose | null = null;
  private h = { pitch: 0, yaw: 0, roll: 0, vp: 0, vy: 0, vr: 0, tp: 0, ty: 0, tr: 0, nextShiftAt: 2 };
  private beat = { pitch: 0, yaw: 0, roll: 0, vp: 0, vy: 0, vr: 0 };
  private nodNextAt = 2.4;
  private pendingNodAt = -1;
  private lastBeatAt = -10;
  private speechLean = 0;
  private prevState: HeadState = 'idle';
  private listenTilt = 1;
  private readonly phase = Array.from({ length: 8 }, () => Math.random() * Math.PI * 2);
  /** Hook the eyes in so a glance moves them first. */
  onGlance: ((x: number, y: number, t: number) => void) | null = null;

  /**
   * A stressed syllable: visible emphasis nod with a touch of conversational yaw and roll.
   * Beat state is in degrees and driven by a critically damped spring (peak ≈ v0 / (e * omega)).
   */
  speechBeat(t: number): void {
    if (t - this.lastBeatAt < 0.45) return;
    this.lastBeatAt = t;
    this.beat.vp += 16 + Math.random() * 12;
    this.beat.vy += (Math.random() - 0.5) * 18;
    this.beat.vr += (Math.random() - 0.5) * 14;
  }
  /** Gentle lift and tilt as they draw breath to speak. */
  breath(): void {
    this.beat.vp -= 18;
    this.beat.vr += (Math.random() - 0.5) * 8;
  }
  /** An attentive nod, optionally doubled on the animation clock. */
  nod(t: number, double = true): void {
    this.beat.vp += 24 + Math.random() * 10;
    this.beat.vr += (Math.random() - 0.5) * 8;
    if (double) this.pendingNodAt = t + 0.28;
  }

  pose(bones: string[], dt: number, t: number, st: HeadState, viewer: Viewer | null, contactMix: number, speechEnv: number, _jaw: number, activeListening = false): Pose {
    const ph = this.phase, h = this.h;
    // Posture per state: where the attention target wanders around, and how far (degrees of yaw span).
    let baseP = 0, baseY = 0, baseR = 0, spread = 5 - 2 * contactMix, shiftEvery = 4.5;
    if (st === 'listening') {
      baseP = (activeListening ? 3.2 : 2.4) * DEG;
      baseR = (activeListening ? 3.2 : 2.2) * this.listenTilt * DEG;
      spread = activeListening ? 2.8 : 2.2;
      shiftEvery = activeListening ? 4.2 : 5.5;
    }
    if (st === 'thinking')  { baseP = -2.8 * DEG; baseY = 5.5 * DEG; baseR = 5.5 * DEG; spread = 3.5; shiftEvery = 3.4; }
    if (st === 'speaking' || speechEnv > 0.5) { baseP = 0.6 * DEG; spread = 5.5; shiftEvery = 2.8; }
    if (st !== this.prevState) {
      this.prevState = st;
      h.nextShiftAt = t + 0.15;
      if (st === 'listening') {
        this.listenTilt = Math.random() < 0.5 ? -1 : 1;
        this.nodNextAt = t + 1.4 + Math.random() * 1.6;
      }
    }
    if (t >= h.nextShiftAt) {
      if (st === 'listening' && Math.random() < 0.35) this.listenTilt *= -1;
      h.tp = baseP + (Math.random() - 0.5) * spread * 0.55 * DEG;
      h.ty = baseY + (Math.random() - 0.5) * spread * DEG;
      h.tr = baseR + (Math.random() - 0.5) * spread * 0.65 * DEG;
      h.nextShiftAt = t + shiftEvery * (0.6 + Math.random() * 0.85);
      if (st === 'thinking' && Math.random() < 0.35) h.ty += 6.5 * DEG * (Math.random() < 0.5 ? -1 : 1);
      // Idle: every so often a proper glance to one side. The eyes go first; the head follows on its spring.
      if ((st === 'idle' || st === 'active') && Math.random() < 0.22 && contactMix < 0.5) {
        const side = Math.random() < 0.5 ? -1 : 1;
        h.ty += side * (4.5 + Math.random() * 3.5) * DEG;
        h.tr -= side * 1.8 * DEG;
        this.onGlance?.(side * 0.35, (Math.random() - 0.3) * 0.15, t);
      }
    }
    [h.pitch, h.vp] = spring(h.pitch, h.vp, h.tp, 1.8, dt);
    [h.yaw, h.vy] = spring(h.yaw, h.vy, h.ty, 1.5, dt);
    [h.roll, h.vr] = spring(h.roll, h.vr, h.tr, 1.4, dt);

    // Beats: smooth critically damped spring back to zero; listening adds affirmative nods.
    const b = this.beat;
    if (this.pendingNodAt > 0 && t >= this.pendingNodAt) {
      this.pendingNodAt = -1;
      b.vp += 17 + Math.random() * 6;
    }
    if (st === 'listening' && t >= this.nodNextAt) {
      this.nod(t, activeListening || Math.random() < 0.55);
      this.nodNextAt = t + (activeListening ? 1.8 + Math.random() * 2.0 : 2.8 + Math.random() * 3.4);
    }
    [b.pitch, b.vp] = spring(b.pitch, b.vp, 0, 5.0, dt);
    [b.yaw, b.vy] = spring(b.yaw, b.vy, 0, 4.5, dt);
    [b.roll, b.vr] = spring(b.roll, b.vr, 0, 4.2, dt);

    // Breath (14–20/min), slow weight-shift sway, micro-noise, and a gentle speech lean.
    const bpm = 14 + 6 * speechEnv;
    const breathe = (0.5 - 0.5 * Math.cos(t * 2 * Math.PI * bpm / 60 + ph[0])) * -0.55 * DEG;
    const swayY = Math.sin(t * 2 * Math.PI * 0.07 + ph[5]) * 1.8 * DEG;
    const swayR = Math.sin(t * 2 * Math.PI * 0.05 + ph[6]) * 1.3 * DEG;
    const nP = (Math.sin(t * 0.9 + ph[1]) + Math.sin(t * 1.7 + ph[2]) * 0.5) * 0.22 * DEG;
    const nY = (Math.sin(t * 0.7 + ph[3]) + Math.sin(t * 1.3 + ph[4]) * 0.5) * 0.28 * DEG;
    const nR = Math.sin(t * 0.5 + ph[5]) * 0.24 * DEG;
    // No per-syllable nod: tying pitch to the jaw bobbed the head at 9°/s on every word, which read as
    // jumping (logged 2026-11-08). Speech only lowers the head a little, slowly, through the envelope.
    this.speechLean += (speechEnv * 0.65 * DEG - this.speechLean) * (1 - Math.exp(-2.2 * dt));
    const speechNod = this.speechLean;
    // Follow the viewer, fading in with eye contact.
    const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    const vx = viewer ? lim(viewer.x * 22, 12) * DEG * contactMix : 0, vy = viewer ? lim(viewer.y * 10, 6) * DEG * contactMix : 0;

    const pitch = h.pitch + b.pitch * DEG + breathe + nP + speechNod + vy;
    const yaw = h.yaw + b.yaw * DEG + nY * (1 + speechEnv) + swayY + vx;
    const roll = h.roll + b.roll * DEG + nR + swayR;
    this.yaw = yaw; this.pitch = pitch;

    // Distribute along the chain: lower bones take less, the head takes the most.
    const n = bones.length;
    const share = n === 1 ? [1] : n === 2 ? [0.4, 0.6] : n === 3 ? [0.25, 0.3, 0.45] : [0.2, 0.25, 0.25, 0.3];
    const out: Pose = {};
    bones.forEach((bone, i) => { out[bone] = [pitch * share[i], yaw * share[i], roll * share[i]]; });
    this.lastPose = out;
    return out;
  }
}
