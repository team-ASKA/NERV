/**
 * Decides when the student begins to speak and when they stop, from the speech
 * detector's figure for every 32 ms.
 */

export const FRAME_MS = 32;
/** A silence this long ends a stretch of speech. Whether it ends the answer is for the server to say. */
export const STOP_MS = 220;

/** Quieter than this, compared with how the student usually sounds, is someone else in the room. */
const FAR = 0.07;
/** But if it goes on for this long it is the student after all, further from the microphone. */
const FAR_FRAMES = 45;

export class SpeechGate {
  speaking = false;
  /** How loud this person usually is. Zero until known. */
  private usual = 0;
  private run = 0;
  private quiet = 0;
  private far = 0;

  /**
   * `likely` is the chance that this frame holds speech, `loud` its strength.
   * `strict` while the interviewer talks: their own voice may leak in, and a
   * cough must not stop them.
   */
  step(likely: number, loud: number, strict: boolean): 'start' | 'stop' | null {
    const distant = this.usual > 0 && loud < this.usual * FAR;
    if (distant && likely >= 0.6) {
      this.far += 1;
      if (this.far >= FAR_FRAMES) {
        this.usual = 0;
        this.far = 0;
      }
    } else if (!distant) this.far = 0;

    if (!this.speaking) {
      this.run = !distant && likely >= (strict ? 0.75 : 0.5) ? this.run + 1 : 0;
      if (this.run < (strict ? 4 : 2)) return null;
      this.speaking = true;
      this.run = 0;
      this.quiet = 0;
      return 'start';
    }
    if (!distant && likely >= 0.35) {
      this.quiet = 0;
      if (likely > 0.8) this.usual = this.usual ? this.usual * 0.98 + loud * 0.02 : loud;
      return null;
    }
    this.quiet += 1;
    if (this.quiet * FRAME_MS < STOP_MS) return null;
    this.speaking = false;
    return 'stop';
  }

  /** Milliseconds since the last frame that held speech. */
  get silence(): number {
    return this.quiet * FRAME_MS;
  }

  /** The microphone was switched off. */
  stop(): void {
    this.speaking = false;
    this.run = 0;
    this.quiet = 0;
  }
}
