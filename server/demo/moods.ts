/**
 * How the sample students came across, and what the interviewer made of it.
 * What a microphone, a camera and a clock would have measured is invented. What
 * it means is worked out by the reader of real interviews (shared/mood.ts).
 */

import type { Area } from '../../shared/rounds.js';
import { FACE_PARTS, MoodReader, usualFrom, type FacePart, type Mood, type MoodKind, type Tone } from '../../shared/mood.js';
import type { Purpose } from '../../shared/plannedTurn.js';
import { LOST } from './answers.js';

/** How often somebody whose answer earned this mark feels like this. */
const BY_MARK: ReadonlyArray<ReadonlyArray<readonly [MoodKind, number]>> = [
  [['unsure', 4], ['tense', 2], ['flat', 1]],
  [['unsure', 3], ['tense', 2], ['flat', 2], ['sure', 2]],
  [['even', 3], ['unsure', 3], ['tense', 2], ['flat', 1], ['sure', 1]],
  [['even', 3], ['sure', 3], ['unsure', 2], ['keen', 2], ['tense', 1]],
  [['keen', 4], ['sure', 4], ['even', 2]],
];
/** What it does to them, against their own usual. */
const SHOWN: Record<MoodKind, { pitch: number; moves: number; tilt: number; face: Partial<Record<FacePart, number>>; delay: number; still: number }> = {
  keen: { pitch: 2.4, moves: 1.1, tilt: 3.6, face: { smile: 0.26 }, delay: 700, still: 0.16 },
  sure: { pitch: 0.2, moves: 0.1, tilt: 0.5, face: { smile: 0.03 }, delay: 420, still: 0.06 },
  even: { pitch: 0, moves: 0, tilt: 0, face: {}, delay: 1_300, still: 0.27 },
  unsure: { pitch: -0.2, moves: -0.1, tilt: -0.4, face: {}, delay: 4_600, still: 0.55 },
  tense: { pitch: 3.6, moves: -0.6, tilt: 0, face: { wide: 0.04, frown: 0.03, brows: -0.08 }, delay: 2_300, still: 0.36 },
  flat: { pitch: -2.4, moves: -0.6, tilt: -3.4, face: { smile: -0.04, brows: -0.08 }, delay: 2_300, still: 0.3 },
};
const REST: Record<FacePart, number> = { smile: 0.05, stretch: 0.012, press: 0.07, frown: 0.002, worry: 0.15, brows: 0.12, lowered: 0.06, squint: 0.28, wide: 0.012, chin: 0.03 };

const HINT: Record<Area, string> = {
  technical: 'Take your time. Which rule or formula does it belong to?',
  core: 'Take your time. Go step by step: what would you do first?',
  hr: 'Take your time. Think of one real day in your life. What happened?',
};
const DEEPER: Record<Area, string> = {
  technical: 'I like that. And what else follows from it?',
  core: 'Good. And what would you think of next?',
  hr: 'I like that. Tell me a little more about it.',
};
/** Second questions of either sort in one round. */
const MOST = 2;

export interface SampleTurn {
  role: 'interviewer' | 'candidate';
  text: string;
  slot: number;
  kind: 'main' | 'followup' | null;
  purpose: Purpose | null;
  mood: Mood | null;
}

export class SamplePerson {
  private reader = new MoodReader();
  private readonly tone: Pick<Tone, 'pitch' | 'moves' | 'tilt'>;

  constructor(private readonly r: () => number) {
    this.tone = { pitch: 9 + r() * 15, moves: 1.7 + r() * 0.8, tilt: -15 + r() * 4 };
  }

  /** Another day. */
  returns(): void {
    this.reader = new MoodReader(usualFrom(this.reader.usual));
  }

  /** One round as it was said. Whoever needed help says so first, and `answer` becomes everything they said. */
  round(rows: ReadonlyArray<{ area: Area; question: string; mark: number; said: { answer: string } }>): SampleTurn[] {
    const out: SampleTurn[] = [];
    let extra = 0;
    rows.forEach((x, slot) => {
      const felt = this.pick(BY_MARK[x.mark]!);
      const say = (text: string, as: MoodKind) => out.push({ role: 'candidate', text, slot, kind: null, purpose: null, mood: this.shows(as, text) });
      const stay = (purpose: Purpose, text: string) => out.push({ role: 'interviewer', text, slot, kind: 'followup', purpose, mood: null });
      out.push({ role: 'interviewer', text: x.question, slot, kind: 'main', purpose: null, mood: null });
      const parts = x.said.answer.match(/[^.!?]+[.!?]+/g)?.map((p) => p.trim()) ?? [];
      if (extra < MOST && (x.mark === 1 || x.mark === 2) && felt === 'unsure') {
        extra += 1;
        const lost = LOST[Math.floor(this.r() * 2)]!;
        say(lost, felt);
        stay('hint', HINT[x.area]);
        say(x.said.answer, x.mark === 2 ? 'even' : 'unsure');
        x.said.answer = `${lost}\n${x.said.answer}`;
      } else if (extra < MOST && felt === 'keen' && parts.length > 2) {
        extra += 1;
        const more = parts.pop()!;
        say(parts.join(' '), felt);
        stay('deeper', DEEPER[x.area]);
        say(more, 'keen');
        x.said.answer = `${parts.join(' ')}\n${more}`;
      } else say(x.said.answer, felt);
    });
    return out;
  }

  private pick(from: ReadonlyArray<readonly [MoodKind, number]>): MoodKind {
    let at = this.r() * from.reduce((n, [, w]) => n + w, 0);
    return (from.find(([, w]) => (at -= w) < 0) ?? from[0]!)[0];
  }
  private readonly near = (by: number): number => (this.r() - 0.5) * by;

  private shows(as: MoodKind, text: string): Mood {
    const s = SHOWN[as];
    const { reader, tone, near } = this;
    const voice = Math.max(1_200, text.split(' ').length * 340);
    const whole = voice / (1 - s.still);
    reader.asked(0);
    reader.tone({ ms: voice, pitch: tone.pitch + s.pitch + near(0.8), moves: Math.max(0.4, tone.moves + s.moves + near(0.3)), tilt: tone.tilt + s.tilt + near(1) });
    reader.face({ looks: Math.max(2, Math.round(voice / 400)), parts: FACE_PARTS.map((p) => Math.min(1, Math.max(0, REST[p] + (s.face[p] ?? 0) + near(0.02)))) });
    reader.spoke(s.delay, s.delay + voice / 2);
    reader.spoke(s.delay + whole - voice / 2, s.delay + whole);
    reader.taken();
    const mood = reader.read(text);
    reader.keep(text);
    return mood;
  }
}
