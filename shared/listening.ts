/**
 * Judging what a student just said while they are still in the room: are they
 * finished, are they asking to hear the question again, was it only a nod, or
 * was it our own voice coming back through their speakers.
 *
 * Everything here is quick and deliberately cautious: a wrong guess costs a
 * student part of their answer.
 */

const words = (t: string): string[] => t.toLowerCase().match(/[\p{L}\p{M}\d']+/gu) ?? [];

/** Nobody ends an answer on one of these. */
const UNFINISHED = new Set(
  `and or but so because since although though if when while where which that who whose than as like such also then with without of for from to into onto in on at by
  about between under over through during before after the a an my our your their his her its this these those is are was were be been has have had will would can
  could should must may might not very more most some any each every first second third next i we they he she it's i'm um uh umm uhh hmm er erm actually basically
  means mean suppose example`.split(/\s+/),
);
const HESITATION = /(?:\b(?:um+|uh+|hmm+|er+m?|aa+h?)|,|\.\.\.|…|-)\s*$/i;

/** The silence after a complete thought when nothing is known about the speaker yet. */
const USUAL = 650;
const QUICKEST = 450;
const SLOWEST = 1_400;
/** So much longer than their usual pause must it be before a silence means something else. */
const MARGIN = 130;

/**
 * How one student speaks: the pauses they make in the middle of an answer.
 * Someone who talks without stopping is answered sooner, and someone who stops
 * to think is given more time.
 */
export class Rhythm {
  /** The longest pause inside a recent answer. */
  private pause = USUAL - MARGIN;
  private here = 0;

  /** They were quiet for this many milliseconds and then went on with the same answer. */
  wentOn(ms: number): void {
    this.here = Math.max(this.here, ms);
    this.pause = Math.max(this.pause, Math.min(ms, SLOWEST));
  }
  /** That answer is over. A long pause is forgotten slowly, and a short answer says nothing either way. */
  answered(text: string): void {
    if (words(text).length >= 12) this.pause = Math.max(this.here, this.pause * 0.8);
    this.here = 0;
  }
  /** The silence that ends a complete thought, for this student. */
  get wait(): number {
    return Math.round(Math.min(SLOWEST, Math.max(QUICKEST, this.pause + MARGIN)));
  }
}

/**
 * How long a silence must last before the answer is taken as finished, in
 * milliseconds. A complete thought is answered quickly; someone who stopped in
 * the middle of a sentence is left to think.
 */
export function patience(answer: string, wait = USUAL): number {
  const w = words(answer);
  if (!w.length) return 2_500;
  const last = w[w.length - 1]!;
  if (HESITATION.test(answer.trim().replace(/[.!?।]+$/, '')) || UNFINISHED.has(last)) return 2_200;
  if (isDone(answer)) return QUICKEST;
  // Two or three words are often the start of something longer.
  if (w.length < 6) return Math.round(wait * 1.9);
  if (w.length < 14) return Math.round(wait * 1.3);
  return wait;
}

/** The final transcript changed nothing that matters: at most, how the last word ends. */
export function sameAnswer(running: string, final: string): boolean {
  const a = words(running);
  const b = words(final);
  return a.length > 0 && a.length === b.length && a.every((w, i) => w === b[i] || (i === a.length - 1 && b[i]!.startsWith(w)));
}

/** "That's all, sir", "I don't know": they have said they are finished. */
const isDone = (answer: string): boolean =>
  /\b(that'?s (all|it)|that is (all|it)|thank you|i (don'?t|do not) know( the answer| this| that)?|no idea|(pass|skip) (this|it)|not sure)( sir| ma'?am| madam)?$/.test(words(answer).join(' '));

/**
 * Spots a request to hear the question again, in English or Hinglish. The
 * whole utterance has to be short and has to ask for a repeat, because a false
 * match throws away a real answer.
 */
const REPEAT =
  /\b(repeat|say)\s+(that|it|the question|this|your question)(\s+(again|once more|one more time))?\b|\b(come again|one more time|once again please|(didn'?t|did not|couldn'?t|could not) (hear|catch|get) (you|that|it|the question))\b|\b(phir se|fir se|dobara|ek baar aur)\b|फिर से|दोबारा|एक बार और/iu;
/** "say that" alone is not a repeat request; "say that again" is. */
const BARE_SAY = /\bsay\s+(that|it|the question|this|your question)\b(?!\s+(again|once more|one more time))/i;

export function isRepeatRequest(text: string): boolean {
  const clean = text.trim();
  return Boolean(clean) && clean.split(/\s+/).length <= 14 && REPEAT.test(clean) && !BARE_SAY.test(clean);
}

/**
 * Spots a request to clarify, rephrase, or explain what the question is asking
 * (English or Hinglish), without mistaking a student's real explanation for one.
 */
const CLARIFY =
  /\b(clarify|rephrase|elaborate|break\s+(?:that|it)\s+down)\b|\b(?:can|could|would|will|please)?\s*(?:you\s+)?explain\s+(?:that|it|this|the\s+question|what\s+you\s+mean|a\s+bit\s+more|more|again)\b|\bwhat\s+(?:do\s+you\s+mean|does\s+(?:that|this|it)\s+mean|are\s+you\s+asking)\b|\b(?:i\s+)?(?:don'?t|do\s+not|didn'?t|did\s+not|couldn'?t|could\s+not)\s+(?:understand|get|follow)\s*(?:that|it|this|the\s+question|what\s+you\s+(?:mean|asked))?\b|\bput\s+(?:that|it)\s+(?:another|a\s+different)\s+way\b|\b(samajh\s+nahi|samjha\s+dijiye|samjha\s+do|thoda\s+aur\s+(?:explain|bata)|matlab\s+kya)\b|समझ\s*नहीं|समझा\s*(?:दीजिए|दो)|मतलब\s*क्या/iu;
const SELF_EXPLAIN = /\b(let\s+me|i\s+will|i'?ll|i\s+can|to|that)\s+explain\b/i;

export function isClarificationRequest(text: string): boolean {
  const clean = text.trim();
  return Boolean(clean) && clean.split(/\s+/).length <= 18 && CLARIFY.test(clean) && !SELF_EXPLAIN.test(clean);
}

const NODS = new Set('yes yeah yep ya ok okay okey sure right hmm hm mm mhm haan ha ji sir madam maam ma\'am thank thanks you understood fine alright all good morning afternoon evening hello hi हाँ हां जी ठीक नमस्ते'.split(' '));

/** "Okay sir" said over the question is a nod, not the answer to it. */
export function isNod(text: string): boolean {
  const w = words(text);
  return w.length > 0 && w.length <= 4 && w.every((x) => NODS.has(x));
}

/** Mostly the interviewer's own words: speaker echo the browser let through. */
export function isEcho(heard: string, question: string): boolean {
  const said = words(heard).filter((x) => x.length >= 3);
  if (said.length < 3) return false;
  const asked = new Set(words(question));
  return said.filter((x) => asked.has(x)).length / said.length >= 0.7;
}
