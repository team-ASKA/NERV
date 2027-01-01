/**
 * A quick look at how much an answer says, without a model. It decides whether
 * a follow-up is worth asking and recognises "I don't know". It never decides
 * a mark on its own, apart from saying nothing at all.
 */

export interface AnswerQuality {
  /** 0..1. 0.5 is an ordinary, adequate answer. */
  score: number;
  /** `brief` is a very short answer that may still be fully correct. */
  label: 'blank' | 'brief' | 'thin' | 'adequate' | 'substantive';
  words: number;
}

const NON_ANSWER =
  /(?:\b(?:i (?:really )?(?:don'?t|do not) know|no idea|not sure|i forgot|can'?t remember|cannot remember|skip (?:this|that)|pass on this|(?:mujhe )?(?:nahi|nahin) (?:pata|maloom)|(?:pata|maloom) (?:nahi|nahin))\b|(?:मुझे\s+)?(?:नहीं\s+(?:पता|मालूम)|(?:पता|मालूम)\s+नहीं))/iu;

const FILLER = /\b(um+|uh+|er+|like|you know|basically|actually|i mean|kind of|sort of|stuff like that)\b/gi;

/** Said around an answer without being part of one. */
const POLITE = /\b(sir|ma'?am|madam|sorry|honestly?|well|okay|ok|to|be|i|i'm|am|the|this|that|it|for|of|about|have|answer|question)\b/gi;

/** What turns "I'm not sure" into an attempt. */
const ATTEMPT = /(?:\b(?:but|maybe|may be|perhaps|probably|i think|i guess|it (?:is|may|might|could|should)|because|lekin|shayad)\b|लेकिन|शायद|क्योंकि|मगर)/iu;

/** Signs that an answer gives a reason, a number, an order of actions or a real incident. */
const SPECIFIC =
  /\b(\d+(\.\d+)?%?|because|therefore|so that|instead of|for example|which means|first|then|after that|raise the alarm|inform|report|we (used|made|built|chose|won|lost)|i (used|made|built|chose|learnt|learned|decided|told))\b/gi;

const said = (t: string): number => t.replace(FILLER, ' ').replace(POLITE, ' ').match(/[\p{L}\d]+/gu)?.length ?? 0;

/**
 * "I don't know", and nothing else. "Not sure, but I think it floats because
 * it is lighter" is an attempt, and so is an answer followed by a doubt:
 * neither may be marked as silence.
 */
function saysNothing(answer: string, words: number): boolean {
  const m = NON_ANSWER.exec(answer);
  if (!m || m.index >= 60 || words >= 30) return false;
  if (said(answer.slice(0, m.index)) >= 4) return false;
  const after = answer.slice(m.index + m[0].length);
  const turn = ATTEMPT.exec(after);
  return !turn || said(after.slice(turn.index + turn[0].length)) < 2;
}

/**
 * A quick guess at how much the last answer said, made on every turn without
 * waiting for a model. The interviewer model still reads the whole answer, so a
 * wrong guess costs one follow-up more or less, nothing else.
 */
export function estimateAnswerQuality(text: string | undefined | null): AnswerQuality {
  const answer = (text ?? '').trim();
  const words = answer ? answer.split(/\s+/).length : 0;
  if (words === 0) return { score: 0, label: 'blank', words };
  if (saysNothing(answer, words)) return { score: 0.08, label: 'blank', words };

  // "Twelve volts" or "SOLAS" can be the whole right answer. Length says nothing
  // about correctness here, so stay neutral and let the interviewer judge.
  if (words < 8) return { score: 0.42, label: 'brief', words };

  // Length rises to a plateau, then falls slightly: a 400 word speech is not
  // four times better than 100 words, and often worse.
  let score: number;
  if (words < 20) score = 0.3 + ((words - 8) / 12) * 0.15;
  else if (words < 60) score = 0.45 + ((words - 20) / 40) * 0.2;
  else if (words < 200) score = 0.65;
  else score = 0.6;

  score += Math.min(0.25, (answer.match(SPECIFIC) ?? []).length * 0.05);
  const fillers = (answer.match(FILLER) ?? []).length / words;
  if (fillers > 0.08) score -= Math.min(0.2, (fillers - 0.08) * 1.5);
  if (NON_ANSWER.test(answer)) score -= 0.1;
  // Something was said, so this is never silence.
  score = Math.min(1, Math.max(0.2, score));

  return { score, label: score < 0.42 ? 'thin' : score < 0.65 ? 'adequate' : 'substantive', words };
}

/** How many of the candidate's most recent answers in a row were non-answers. */
export function blankStreak(transcript: ReadonlyArray<{ role: string; text: string }>): number {
  let streak = 0;
  for (let i = transcript.length - 1; i >= 0; i--) {
    const turn = transcript[i]!;
    if (turn.role !== 'candidate') continue;
    if (estimateAnswerQuality(turn.text).label !== 'blank') break;
    streak++;
  }
  return streak;
}
