/** Emotion blending onto ARKit channels. Targets ease in over ~0.3 s. */
import { clamp01, type Emotion } from '../types.js';

type Offsets = Record<string, number>;

// Offsets at intensity 1. Expressive with subtle natural asymmetry, kept within splat-safe limits.
export const EMOTIONS: Record<Emotion, Offsets> = {
  neutral: {},
  warm:       { mouthSmileLeft: 0.44, mouthSmileRight: 0.41, cheekSquintLeft: 0.30, cheekSquintRight: 0.28, eyeSquintLeft: 0.16, eyeSquintRight: 0.15, browInnerUp: 0.08, browOuterUpLeft: 0.07, browOuterUpRight: 0.06, mouthDimpleLeft: 0.20, mouthDimpleRight: 0.18 },
  amused:     { mouthSmileLeft: 0.56, mouthSmileRight: 0.50, cheekSquintLeft: 0.42, cheekSquintRight: 0.38, eyeSquintLeft: 0.28, eyeSquintRight: 0.24, browOuterUpLeft: 0.22, browOuterUpRight: 0.16, browInnerUp: 0.14, mouthDimpleLeft: 0.26, mouthDimpleRight: 0.22, noseSneerLeft: 0.06, noseSneerRight: 0.05 },
  concerned:  { browInnerUp: 0.52, browDownLeft: 0.24, browDownRight: 0.24, eyeSquintLeft: 0.12, eyeSquintRight: 0.12, mouthFrownLeft: 0.18, mouthFrownRight: 0.18, mouthPressLeft: 0.14, mouthPressRight: 0.14, mouthSmileLeft: -0.18, mouthSmileRight: -0.18 },
  surprised:  { browInnerUp: 0.56, browOuterUpLeft: 0.52, browOuterUpRight: 0.50, eyeWideLeft: 0.42, eyeWideRight: 0.42, jawOpen: 0.08, mouthSmileLeft: 0.12, mouthSmileRight: 0.12 },
  thoughtful: { browDownLeft: 0.28, browDownRight: 0.20, browInnerUp: 0.22, browOuterUpRight: 0.12, mouthPressLeft: 0.14, mouthPressRight: 0.14, mouthPucker: 0.06, eyeSquintLeft: 0.14, eyeSquintRight: 0.12 },
};

export class EmotionBlend {
  private target: Offsets = {};
  private current: Offsets = {};

  set(emotion: Emotion, intensity = 1): void {
    const k = clamp01(intensity);
    this.target = Object.fromEntries(Object.entries(EMOTIONS[emotion] ?? {}).map(([n, v]) => [n, v * k]));
  }

  setMix(mix: Partial<Record<Exclude<Emotion, 'neutral'>, number>>): void {
    const target: Offsets = {};
    for (const [name, k] of Object.entries(mix)) {
      if (!k) continue;
      for (const [ch, v] of Object.entries(EMOTIONS[name as Emotion] ?? {})) target[ch] = (target[ch] ?? 0) + v * clamp01(k);
    }
    this.target = target;
  }

  /** Adds the eased offsets onto `w`. */
  apply(w: Record<string, number>, dt: number, lips = 1): void {
    const k = 1 - Math.exp(-4.8 * dt); // NERV: responsive conversational easing
    const cur = this.current;
    const names = new Set([...Object.keys(cur), ...Object.keys(this.target)]);
    for (const n of names) {
      const target = this.target[n] ?? 0;
      cur[n] = (cur[n] ?? 0) + (target - (cur[n] ?? 0)) * k;
      if (Math.abs(cur[n]) < 0.001 && target === 0) { delete cur[n]; continue; }
      // NERV: `lips`: how much of a feeling reaches the mouth. Talking and smiling at once pulls it two ways.
      w[n] = clamp01((w[n] ?? 0) + cur[n] * (/^mouth|^jaw/.test(n) ? lips : 1));
    }
  }
}
