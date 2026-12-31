/**
 * How a student comes across while they answer: keen on the subject, sure of
 * it, unsure, tense, flat, or simply as they always are.
 *
 * Nobody can look inside a person. This compares the voice, the face, the words
 * and the pauses of one answer with how the same person usually is, and says
 * what that most likely means, how far to trust it, and why. The interviewer
 * then reacts the way a good teacher would (shared/plannedTurn.ts). It never
 * touches a mark.
 *
 * The student's device turns sound and picture into a few numbers
 * (src/voice/tone.ts, src/mood) and only those come here. The weights for voice
 * and face were fitted on recordings of people showing feelings. How well it
 * does on people it has never met is in docs/EMOTION.md.
 */

import { estimateAnswerQuality } from './answers.js';

export const MOODS = ['keen', 'sure', 'even', 'unsure', 'tense', 'flat'] as const;
export type MoodKind = (typeof MOODS)[number];

/** How a voice sounds over a stretch of speech, apart from the words. See src/voice/tone.ts. */
export interface Tone {
  /** Milliseconds of voice this is based on. */
  ms: number;
  /** Mean pitch, in semitones above 55 Hz. */
  pitch: number;
  /** How far the pitch moves around that, in semitones: the standard deviation. */
  moves: number;
  /** Decibels above 1 kHz against those below. Effort lifts it. */
  tilt: number;
}

/** What is read off a face, each 0 to 1, in this order. */
export const FACE_PARTS = ['smile', 'stretch', 'press', 'frown', 'worry', 'brows', 'lowered', 'squint', 'wide', 'chin'] as const;
export type FacePart = (typeof FACE_PARTS)[number];

/** The average of several looks at a face, while they were speaking. */
export interface Look {
  looks: number;
  parts: number[];
}

/** What spoke for it. Said to the interviewer, and to the student in the report. */
export const SIGNS = {
  lively: 'a livelier, brighter voice than usual',
  dull: 'a lower, duller voice than usual',
  high: 'a higher voice than usual',
  smile: 'smiling',
  worried: 'a worried look',
  downcast: 'a downcast look',
  quick: 'began at once',
  slow: 'took long to begin',
  pauses: 'more pauses than usual',
  fluent: 'fewer pauses than usual',
  hedges: 'words like "maybe" or "I think"',
  certain: 'words like "definitely"',
  eager: 'words like "love" or "interesting"',
  long: 'a longer answer than usual',
  short: 'a shorter answer than usual',
  blank: 'could not answer',
  sorry: 'said sorry, or that they are nervous',
  listless: 'words like "nothing much"',
} as const;
export type Sign = keyof typeof SIGNS;

export interface Mood {
  kind: MoodKind;
  /** Nearly as likely. */
  also?: MoodKind;
  /** How sure this reading is, 0 to 1. */
  trust: number;
  /** Against their own usual, -1 to 1. */
  energy: number;
  sureness: number;
  calm: number;
  /** What spoke for it, strongest first, at most three. */
  why: Sign[];
}

// ---------------------------------------------------------------------------
// How this person usually is
// ---------------------------------------------------------------------------

type Feature = 'pitch' | 'moves' | 'tilt' | 'delay' | 'still' | 'length' | FacePart;
/** For each feature how many answers are known, and their average. Only numbers: nobody could be recognised by them. */
export type Usual = Partial<Record<Feature, [n: number, mean: number]>>;

/** What is usual for anybody, how much people differ, and how much one person changes from answer to answer. */
interface Norm {
  mean: number;
  people: number;
  answers: number;
}
const NORMS: Record<Feature, Norm> = {
  pitch: { mean: 16.5, people: 5.3, answers: 1.25 },
  moves: { mean: 2.0, people: 0.75, answers: 0.5 },
  tilt: { mean: -13, people: 2.2, answers: 1.9 },
  /** Natural logarithm of the milliseconds between the question and the first word. */
  delay: { mean: 7.2, people: 0.45, answers: 0.65 },
  /** The share of silence inside the answer. */
  still: { mean: 0.27, people: 0.08, answers: 0.14 },
  /** Natural logarithm of the number of words. */
  length: { mean: 3.6, people: 0.5, answers: 0.7 },
  smile: { mean: 0.075, people: 0.079, answers: 0.068 },
  stretch: { mean: 0.016, people: 0.019, answers: 0.02 },
  press: { mean: 0.078, people: 0.065, answers: 0.03 },
  frown: { mean: 0.003, people: 0.005, answers: 0.014 },
  worry: { mean: 0.21, people: 0.23, answers: 0.12 },
  brows: { mean: 0.18, people: 0.19, answers: 0.09 },
  lowered: { mean: 0.076, people: 0.13, answers: 0.042 },
  squint: { mean: 0.3, people: 0.12, answers: 0.055 },
  wide: { mean: 0.013, people: 0.014, answers: 0.01 },
  chin: { mean: 0.043, people: 0.067, answers: 0.035 },
};
const FEATURES = Object.keys(NORMS) as Feature[];
/** The usual is an average over about this many answers, so it follows someone who warms up. */
const MOST = 12;
/** On another day the light, the camera and the microphone are different: what is known counts for less. */
const NEXT_DAY = 4;

/** What was stored about someone, made safe to use. */
export function usualFrom(stored: unknown): Usual {
  const out: Usual = {};
  if (!stored || typeof stored !== 'object') return out;
  for (const f of FEATURES) {
    const v = (stored as Record<string, unknown>)[f];
    if (!Array.isArray(v) || !Number.isFinite(v[0]) || !Number.isFinite(v[1]) || v[0] <= 0) continue;
    out[f] = [Math.min(NEXT_DAY, v[0] as number), v[1] as number];
  }
  return out;
}

/**
 * How far this is from their usual, in ordinary steps from answer to answer.
 * The less is known about someone, the less it says: a high voice means nothing
 * before it is clear how high this voice always is.
 */
function away(usual: Usual, f: Feature, x: number): number {
  const { mean, people, answers } = NORMS[f];
  const [n, own] = usual[f] ?? [0, 0];
  const before = 1 / people ** 2;
  const known = n / answers ** 2;
  const middle = (before * mean + known * own) / (before + known);
  return squash((x - middle) / Math.sqrt(answers ** 2 + 1 / (before + known)));
}
/** Nothing counts for more than three steps. */
const squash = (z: number): number => 3 * Math.tanh(z / 3);

// ---------------------------------------------------------------------------
// The evidence
// ---------------------------------------------------------------------------

type Odds = Record<MoodKind, number>;
interface Evidence {
  odds: Odds;
  /** What the same source says of somebody who is exactly as usual. */
  zero: Odds;
  signs: Partial<Record<MoodKind, Sign>>;
}
const none = (): Odds => ({ keen: 0, sure: 0, even: 0, unsure: 0, tense: 0, flat: 0 });

/** Fitted for keen, even, tense and low: first the level, then one weight for each number. */
type Fit = Record<'keen' | 'even' | 'tense' | 'low', readonly number[]>;
const VOICE: Fit = {
  keen: [-0.93, 0.42, 0.22, 0.56],
  even: [1.0, -0.51, -0.08, 0.02],
  tense: [-0.84, 0.69, -0.24, 0.02],
  low: [0.77, -0.6, 0.09, -0.61],
};
const FACE: Fit = {
  keen: [-1.98, 1.13, 0.12, 0.31, -0.13, -0.12, 0.56, -0.1, 0.36, 0.23, 0.11],
  even: [0.96, -0.43, -0.21, 0.01, -0.41, -0.18, 0.2, -0.12, -0.1, -0.47, 0.01],
  tense: [0.31, -0.18, 0.05, -0.24, 0.32, 0.06, -0.42, 0.17, -0.34, 0.49, -0.24],
  low: [0.71, -0.52, 0.05, -0.08, 0.22, 0.25, -0.35, 0.06, 0.08, -0.26, 0.12],
};

/** How likely one of several is, when nobody knows which. */
const any = (...odds: number[]): number => Math.log(odds.reduce((s, o) => s + Math.exp(o), 0) / odds.length);

function fitted(fit: Fit, steps: readonly number[], how: { gain: number; level: number }, weight: number, signs: Evidence['signs']): Evidence {
  const at = (z: readonly number[]): Odds => {
    const line = (w: readonly number[]) => weight * (how.level * w[0]! + how.gain * z.reduce((s, v, i) => s + v * w[i + 1]!, 0));
    const even = line(fit.even);
    const tense = line(fit.tense);
    const low = line(fit.low);
    // Someone who is unsure can sound even, low or tense: nobody has found one tone for it.
    return { keen: line(fit.keen), sure: even, even, unsure: any(even, low, tense), tense, flat: low };
  };
  return { odds: at(steps), zero: at(steps.map(() => 0)), signs };
}

/** A measure that lies `by` steps higher for these moods than for somebody who is as usual. */
function shifted(step: number, by: Partial<Odds>, more: Evidence['signs'], less: Evidence['signs']): Evidence {
  const odds = none();
  const zero = none();
  for (const k of MOODS) {
    const d = by[k] ?? 0;
    odds[k] = d * step - (d * d) / 2;
    zero[k] = -(d * d) / 2;
  }
  return { odds, zero, signs: step > 0 ? more : less };
}

const told = (odds: Partial<Odds>, of?: MoodKind, sign?: Sign): Evidence => ({ odds: { ...none(), ...odds }, zero: none(), signs: of && sign ? { [of]: sign } : {} });

const count = (text: string, what: RegExp): number => text.match(what)?.length ?? 0;
/** They say themselves that they do not know. In English and in Hinglish. */
const ADMITS = /\b(not (very |really |so |too |that |fully |100 percent )?(sure|certain|confident)|confus(ed|ing)|(don'?t|do not|can'?t|cannot|couldn'?t|not able to) (exactly |really |properly )?(know|remember|recall)|no idea|forgot|i have (a |some )?doubts?|pata nahi|maloom nahi)\b/gi;
const DOUBT = /\b((i|we) (just )?guess|if i('?m| am) not (wrong|mistaken)|correct me if|something like (that|this)|shayad)\b/gi;
const MILD = /\b(maybe|may be|perhaps|probably|possibly|might be|could be|i (think|suppose|feel like)|kind of|sort of|as far as i (know|remember)|or something)\b/gi;
const CERTAIN = /\b(definitely|certainly|of course|obviously|for sure|surely|absolutely|exactly|without (any )?doubt|(i'?m|i am|very|fully|100 percent|hundred percent) (sure|certain|confident)|no doubt|bilkul|pakka)\b/gi;
const EAGER = /\b(love[ds]?|loving|passion(ate)?|excit(ed|ing|es|ement)|fascinat(ed|ing|es|ion)|amazing|awesome|incredible|wonderful|interest(ing|ed)|favou?rite|dream(t|ed|s)?|always wanted|enjoy(ed|s|ing|able)?|proud|can'?t wait|the best part|thrill(ed|ing)?|curious|really (like|want|cool)|so cool|great fun)\b/gi;
const TURNED = /\b(not|never|no|n't|don'?t|didn'?t|doesn'?t|isn'?t|wasn'?t|hardly)\s+(\w+\s+){0,2}$/i;
const SORRY = /\b(sorry|apologi[sz]e|(let me |can i |may i )(start|begin|say it) (again|over)|one (second|minute|moment)|give me a (second|minute|moment))\b/gi;
const NERVOUS = /\bi('?m| am| was| feel| get| got) (a (bit|little) |so |very |really |quite |feeling )*(nervous|tense|tensed|scared|anxious|stressed|afraid|worried)\b/i;
const LISTLESS = /\b(nothing (much|special|like that)|whatever|just like that|no (special |particular |specific )?reason|anything is fine|not (really )?interested|boring|bored|don'?t care|time ?pass|as such nothing)\b/gi;

/** "Not interesting" is no sign of interest. */
function meant(text: string, what: RegExp): number {
  let n = 0;
  for (const m of text.matchAll(what)) if (!TURNED.test(text.slice(Math.max(0, m.index - 30), m.index))) n += 1;
  return n;
}

function fromWords(text: string): Evidence[] {
  const out: Evidence[] = [];
  const words = count(text, /[\p{L}\d']+/gu);
  if (!words) return out;
  const blank = estimateAnswerQuality(text).label === 'blank';
  // "I am not sure" says more than any voice. Among many words a single "maybe" is only a manner of speaking.
  const hedged = Math.min(5, (3 * count(text, ADMITS) + 1.4 * count(text, DOUBT)) * Math.min(1, 45 / words) + 0.6 * count(text, MILD) * Math.min(1, 35 / words));
  // Nobody is "as usual" while they have no answer. The voice then says which of the three it is.
  if (blank) out.push(told({ unsure: 3.2, tense: 1, flat: 1, sure: -2.5, keen: -2 }, 'unsure', 'blank'));
  else if (hedged) out.push(told({ unsure: hedged, sure: -hedged, keen: -0.2 * hedged, tense: 0.2 * hedged }, 'unsure', 'hedges'));
  else if (words >= 12) out.push(told({ unsure: -0.4, sure: 0.3 }));
  const certain = Math.min(1.8, 0.9 * meant(text, CERTAIN));
  if (certain && !blank) out.push(told({ sure: certain, unsure: -certain, keen: 0.2 * certain, tense: -0.4 * certain }, 'sure', 'certain'));
  // "I am passionate about ships" is also what people learn by heart, so without a livelier voice it is not enough.
  const eager = Math.min(2.2, 1.0 * meant(text, EAGER));
  if (eager) out.push(told({ keen: eager, flat: -eager, unsure: -0.3 * eager }, 'keen', 'eager'));
  const sorry = Math.min(1.6, 0.8 * count(text, SORRY)) + (NERVOUS.test(text) ? 2.6 : 0);
  if (sorry) out.push(told({ tense: sorry, unsure: 0.4 * sorry, sure: -0.5 * sorry, keen: -0.5 * sorry }, 'tense', 'sorry'));
  const listless = Math.min(2.2, 1.2 * count(text, LISTLESS));
  if (listless) out.push(told({ flat: listless, keen: -listless }, 'flat', 'listless'));
  return out;
}

// ---------------------------------------------------------------------------
// The reading
// ---------------------------------------------------------------------------

/** How often each happens in an ordinary interview, as odds against being as usual. */
export const BEFORE: Odds = { keen: -0.5, sure: -1.2, even: 0, unsure: -1.4, tense: -1.0, flat: -0.8 };
/**
 * In a talk feelings show less than on a stage. So the same step means more
 * (`gain`), and a face that shows nothing says less (`level`).
 */
export const FROM_STAGE = { voice: { gain: 1.9, level: 1 }, face: { gain: 1.3, level: 0.65 } };
/** A mood is only named when it is this likely. */
const NAMED = 0.42;
/** And the last one is kept until another is clearly likelier, so that the word on the screen does not flicker. */
const STAY = 0.08;
/** An answer shorter than this, in milliseconds, has no pauses worth counting. */
const SPAN = 2_500;

/** What the three meters show: each weighs moods against their opposites. */
const METERS = {
  energy: (o: Odds) => o.keen - o.flat,
  sureness: (o: Odds) => any(o.sure, o.keen) - any(o.unsure, o.tense, o.flat),
  calm: (o: Odds) => any(o.keen, o.sure, o.even, o.flat) - o.tense,
};
/** So much evidence moves a meter three quarters of the way. */
const FAR = { energy: 6, sureness: 2.5, calm: 2.5 };

const mix = (n: number, before: number, m: number, now: number): number => (n * before + m * now) / (n + m);
const round = (v: number, by = 100): number => Math.round(v * by) / by;

const joinTones = (a: Tone | null, b: Tone): Tone => (a ? { ms: a.ms + b.ms, pitch: mix(a.ms, a.pitch, b.ms, b.pitch), moves: mix(a.ms, a.moves, b.ms, b.moves), tilt: mix(a.ms, a.tilt, b.ms, b.tilt) } : b);
const joinLooks = (a: Look | null, b: Look): Look => (a ? { looks: a.looks + b.looks, parts: b.parts.map((v, i) => mix(a.looks, a.parts[i]!, b.looks, v)) } : b);

/** Speech without a pause in it. */
export interface Stretch {
  from: number;
  to: number;
  tone: Tone | null;
  face: Look | null;
}
/** What was measured in one answer. */
interface Measured {
  facts: Partial<Record<Feature, number>>;
  /** Milliseconds of voice, and looks at the face, that it is based on. */
  voice: number;
  looks: number;
}

/** Puts one answer together, bit by bit, and remembers how this person usually is. */
export class MoodReader {
  /** When the question had been heard to its end. */
  private at: number | null = null;
  private said: Stretch[] = [];
  /** They are speaking, or a moment ago they were: what has come in of it. */
  private open: Pick<Stretch, 'tone' | 'face'> = { tone: null, face: null };
  /** So many stretches were taken as the answer. What came after them may be something else. */
  private answer = 0;
  private named: MoodKind = 'even';

  constructor(readonly usual: Usual = {}) {}

  /** The question has been heard to its end, or nobody knows when. */
  asked(at: number | null): void {
    // Words that began before the question had ended say nothing about how long they had to think.
    this.at = this.said.length ? null : at;
  }

  tone(t: Tone): void {
    this.open.tone = joinTones(this.open.tone, t);
  }
  face(l: Look): void {
    if (l.parts.length === FACE_PARTS.length && l.looks > 0) this.open.face = joinLooks(this.open.face, l);
  }
  /** They spoke from one moment to another. What came in of voice and face belongs to it. */
  spoke(from: number, to: number): Stretch {
    const s = { from, to: Math.max(from, to), ...this.open };
    this.said.push(s);
    this.open = { tone: null, face: null };
    return s;
  }
  /** There were no words in it: a cough, or somebody else in the room. */
  wordless(s: Stretch): void {
    const i = this.said.indexOf(s);
    if (i < 0) return;
    this.said.splice(i, 1);
    if (i < this.answer) this.answer -= 1;
  }

  /** Everything so far is taken as the answer. */
  taken(): void {
    this.answer = this.said.length;
  }
  /** It was not finished: what follows belongs to it, too. */
  goesOn(): void {
    this.answer = 0;
  }
  /** What was heard since then were no words of theirs, or none that answer anything. */
  unsaid(): void {
    this.said.length = this.answer;
    this.open = { tone: null, face: null };
  }

  private measure(said: ReadonlyArray<Pick<Stretch, 'tone' | 'face'> & Partial<Stretch>>): Measured {
    const facts: Measured['facts'] = {};
    let tone: Tone | null = null;
    let face: Look | null = null;
    let first: number | null = null;
    let last = 0;
    let spoken = 0;
    for (const s of said) {
      if (s.tone) tone = joinTones(tone, s.tone);
      if (s.face) face = joinLooks(face, s.face);
      if (s.from === undefined || s.to === undefined) continue;
      first ??= s.from;
      last = Math.max(last, s.to);
      spoken += s.to - s.from;
    }
    if (tone) Object.assign(facts, { pitch: tone.pitch, moves: tone.moves, tilt: tone.tilt });
    if (face) for (const [i, p] of FACE_PARTS.entries()) facts[p] = face.parts[i]!;
    if (first !== null) {
      if (this.at !== null && first > this.at) facts.delay = Math.log(Math.max(200, first - this.at));
      if (last - first >= SPAN) facts.still = Math.max(0, 1 - spoken / (last - first));
    }
    return { facts, voice: tone?.ms ?? 0, looks: face?.looks ?? 0 };
  }

  private evidence(text: string, { facts, voice, looks }: Measured): Evidence[] {
    const { usual } = this;
    const step = (f: Feature) => away(usual, f, facts[f]!);
    const out = fromWords(text);
    if (voice) out.push(fitted(VOICE, [step('pitch'), step('moves'), step('tilt')], FROM_STAGE.voice, voice / (voice + 800), { keen: 'lively', tense: 'high', flat: 'dull' }));
    if (looks) out.push(fitted(FACE, FACE_PARTS.map(step), FROM_STAGE.face, looks / (looks + 2), { keen: 'smile', tense: 'worried', flat: 'downcast' }));
    if (facts.still !== undefined) out.push(shifted(step('still'), { unsure: 1, sure: -0.9, keen: -0.4, tense: 0.3, flat: 0.2 }, { unsure: 'pauses', tense: 'pauses' }, { sure: 'fluent', keen: 'fluent' }));
    // Whoever says "um" at once has not thought any faster, so a quick start only counts for so much.
    if (facts.delay !== undefined) out.push(shifted(Math.max(-1.2, step('delay')), { unsure: 0.8, sure: -0.9, keen: -0.6, tense: 0.3, flat: 0.4 }, { unsure: 'slow', flat: 'slow' }, { sure: 'quick', keen: 'quick' }));
    const words = lengthOf(text);
    // Typed words are counted by nobody: people write less than they say.
    if (words && this.said.length) out.push(shifted(away(usual, 'length', words), { keen: 0.6, sure: 0.2, unsure: -0.4, tense: -0.2, flat: -0.6 }, { keen: 'long' }, { flat: 'short', unsure: 'short' }));
    return out;
  }

  private weigh(text: string, m: Measured): { chance: Odds; evidence: Evidence[] } {
    const evidence = this.evidence(text, m);
    const sum = { ...BEFORE };
    for (const e of evidence) for (const k of MOODS) sum[k] += e.odds[k];
    const top = Math.max(...MOODS.map((k) => sum[k]));
    const total = MOODS.reduce((s, k) => s + Math.exp(sum[k] - top), 0);
    const chance = none();
    for (const k of MOODS) chance[k] = Math.exp(sum[k] - top) / total;
    return { chance, evidence };
  }

  /** How the answer comes across so far, given the words heard so far. */
  read(text: string): Mood {
    const { chance, evidence } = this.weigh(text, this.measure([...this.said, this.open]));
    const ranked = [...MOODS].sort((a, b) => chance[b] - chance[a]);
    let kind = ranked[0]!;
    if (chance[this.named] > chance[kind] - STAY) kind = this.named;
    if (kind !== 'even' && chance[kind] < NAMED) kind = 'even';
    this.named = kind;
    const also = ranked.find((k) => k !== kind && k !== 'even');
    const meter = (of: keyof typeof METERS) => round(Math.tanh(evidence.reduce((s, e) => s + METERS[of](e.odds) - METERS[of](e.zero), 0) / FAR[of]));
    const against = (e: Evidence) => e.odds[kind] - MOODS.reduce((s, k) => s + (k === kind ? 0 : e.odds[k] * chance[k]), 0) / Math.max(0.01, 1 - chance[kind]);
    const why = evidence
      .flatMap((e) => {
        const sign = e.signs[kind];
        return sign ? [{ sign, by: against(e) }] : [];
      })
      .filter((s) => s.by >= 0.3)
      .sort((a, b) => b.by - a.by)
      .map((s) => s.sign);
    return {
      kind,
      ...(also && chance[also] >= Math.max(0.2, chance[kind] * 0.5) ? { also } : {}),
      trust: round(chance[kind]),
      energy: meter('energy'), sureness: meter('sureness'), calm: meter('calm'),
      why: [...new Set(why)].slice(0, 3),
    };
  }

  /** The answer that was taken is over. It becomes a part of how this person usually is, the less so the more unusual it was. */
  keep(text: string): void {
    const { usual } = this;
    const measured = this.measure(this.said.slice(0, this.answer));
    const { facts, voice, looks } = measured;
    const { chance } = this.weigh(text, measured);
    const plain = 0.25 + 0.75 * (chance.even + chance.sure);
    const words = lengthOf(text);
    if (words && this.answer) facts.length = words;
    for (const f of FEATURES) {
      const x = facts[f];
      if (x === undefined) continue;
      const much = f === 'pitch' || f === 'moves' || f === 'tilt' ? Math.min(1, voice / 3_000) : (FACE_PARTS as readonly string[]).includes(f) ? Math.min(1, looks / 5) : 1;
      const w = much * plain;
      const [n, mean] = usual[f] ?? [0, 0];
      const before = Math.min(n, MOST - w);
      usual[f] = [round(before + w), round(mix(before, mean, w, x), 10_000)];
    }
    // On to the next answer. They may have begun it already.
    this.said = this.said.slice(this.answer);
    this.answer = 0;
    this.at = null;
    this.named = 'even';
  }
}

const lengthOf = (text: string): number => {
  const n = count(text, /[\p{L}\d']+/gu);
  return n ? Math.log(n) : 0;
};

// ---------------------------------------------------------------------------
// What the interviewer makes of it
// ---------------------------------------------------------------------------

/** How the interviewer's voice changes: its pace, where 1 is normal, and how much life is in it, 0 to 1. */
export interface Manner {
  pace: number;
  life: number;
}
const MANNERS: Record<MoodKind, Manner | null> = {
  keen: { pace: 1.05, life: 0.85 },
  sure: null,
  even: null,
  unsure: { pace: 0.94, life: 0.6 },
  tense: { pace: 0.9, life: 0.5 },
  flat: { pace: 1.03, life: 0.85 },
};
/** Null for the voice as it always is. */
export const mannerFor = (m: Mood | null | undefined): Manner | null => (m ? MANNERS[m.kind] : null);

/** Somebody who is searching for words gets a little more silence before the answer counts as finished, in milliseconds. */
export const extraPatience = (m: Mood | null | undefined): number => (m?.kind === 'unsure' || m?.kind === 'tense' ? 300 : 0);

/** Aggregate candidate mood readings into a concise delivery summary, or null when too few exist. */
export function summarizeDelivery(rows: ReadonlyArray<{ mood: Mood | null }>): {
  total: number;
  counts: Record<MoodKind, number>;
  energy: number;
  sureness: number;
  calm: number;
  topSigns: Array<{ sign: Sign; count: number }>;
} | null {
  const counts: Record<MoodKind, number> = { keen: 0, sure: 0, even: 0, unsure: 0, tense: 0, flat: 0 };
  const signCounts = new Map<Sign, number>();
  let total = 0;
  let energy = 0;
  let sureness = 0;
  let calm = 0;
  for (const r of rows) {
    const m = r.mood;
    if (!m || typeof m !== 'object' || !(MOODS as readonly string[]).includes(m.kind)) continue;
    total += 1;
    counts[m.kind] += 1;
    energy += Number.isFinite(m.energy) ? m.energy : 0;
    sureness += Number.isFinite(m.sureness) ? m.sureness : 0;
    calm += Number.isFinite(m.calm) ? m.calm : 0;
    if (Array.isArray(m.why)) {
      for (const s of m.why) {
        if (s in SIGNS) signCounts.set(s, (signCounts.get(s) ?? 0) + 1);
      }
    }
  }
  if (total < 3) return null;
  const topSigns = [...signCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([sign, count]) => ({ sign, count }));
  return {
    total,
    counts,
    energy: Math.round((energy / total) * 100) / 100,
    sureness: Math.round((sureness / total) * 100) / 100,
    calm: Math.round((calm / total) * 100) / 100,
    topSigns,
  };
}
