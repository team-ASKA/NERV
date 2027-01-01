import { describe, expect, it } from 'vitest';
import { blankStreak, estimateAnswerQuality } from './answers';

const say = (...answers: string[]) => answers.flatMap((text) => [{ role: 'interviewer', text: 'Q?' }, { role: 'candidate', text }]);

describe('how much an answer says', () => {
  it('does not treat a short, possibly correct answer as no answer', () => {
    for (const a of ['Twelve volts.', 'SOLAS', 'It turns right, to starboard']) expect(estimateAnswerQuality(a).label).toBe('brief');
  });

  it('recognises non-answers in English and Hinglish', () => {
    for (const a of ["I don't know", 'mujhe nahi pata', 'pata nahi sir', 'मुझे नहीं पता', 'पता नहीं सर', '']) expect(estimateAnswerQuality(a).label).toBe('blank');
    expect(estimateAnswerQuality('मुझे पक्का पता नहीं लेकिन समुद्र के पानी की डेंसिटी ज्यादा होती है').label).not.toBe('blank');
  });

  it('does not take doubt inside a real attempt for no answer', () => {
    const a = 'The ship floats because it displaces its own weight of water. I am not sure about the exact density, but sea water is denser than river water, so she sits higher at sea.';
    expect(estimateAnswerQuality(a).label).not.toBe('blank');
  });

  it('never takes a hedged answer for silence, because silence is marked 0', () => {
    for (const a of [
      "I'm not sure, but I think the anode protects the hull",
      'Not sure sir, maybe it turns to starboard',
      "I don't know exactly but it is because sea water is denser",
      'Because the sea water is denser. Not sure about the number.',
      'Raise the alarm and inform the bridge. I forgot the rest.',
    ]) expect(estimateAnswerQuality(a).label, a).not.toBe('blank');
  });

  it('still recognises a polite refusal', () => {
    for (const a of [
      "Sorry sir, honestly I don't know the answer to this question",
      'I have no idea what a sacrificial anode is',
      "I don't know but sorry",
      'Can we skip this question please',
      'mujhe nahi pata sir',
    ]) expect(estimateAnswerQuality(a).label, a).toBe('blank');
  });

  it('counts blanks in a row, from the last answer back', () => {
    expect(blankStreak(say('no idea', 'A good long answer that explains what the rudder does', 'no idea', 'not sure'))).toBe(2);
    expect(blankStreak(say('no idea', 'Twelve volts.'))).toBe(0);
    expect(blankStreak([])).toBe(0);
  });
});
