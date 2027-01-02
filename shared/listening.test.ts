import { describe, expect, it } from 'vitest';
import { Rhythm, isClarificationRequest, isEcho, isNod, isRepeatRequest, patience, sameAnswer } from './listening';

describe('patience', () => {
  it('waits longest for someone who stopped part way', () => {
    for (const a of ['The ship floats because', 'I would inform the officer and', 'Buoyancy is the, um', 'First I will raise the alarm, then', 'It depends on the.', 'Pressure increases with depth, so...'])
      expect(patience(a), a).toBeGreaterThanOrEqual(2_000);
  });
  it('answers a finished thought quickly', () => {
    expect(patience('The ship floats because it displaces water equal to its own weight, so the upthrust balances the weight.')).toBeLessThanOrEqual(700);
    expect(patience('जहाज इसलिए तैरता है क्योंकि वह अपने वजन के बराबर पानी हटाता है और उत्प्लावन बल उसे ऊपर रखता है।')).toBeLessThanOrEqual(700);
    expect(patience("I don't know, sir.")).toBeLessThanOrEqual(600);
    expect(patience("That's all, sir.")).toBeLessThanOrEqual(600);
  });
  it('gives a short start a little longer', () => {
    expect(patience('Upthrust.')).toBeGreaterThan(patience('It is the upward force that a fluid gives.'));
  });
});

describe('the rhythm of one student', () => {
  const full = 'The ship floats because it displaces water equal to its own weight, so the upthrust balances the weight.';
  it('answers sooner when they never stop part way, but never at once', () => {
    const r = new Rhythm();
    const first = r.wait;
    for (let i = 0; i < 10; i++) r.answered(full);
    expect(r.wait).toBeLessThan(first);
    expect(r.wait).toBeGreaterThanOrEqual(450);
  });
  it('waits past the pauses they are known to make, and forgets them slowly', () => {
    const r = new Rhythm();
    r.wentOn(900);
    expect(r.wait).toBeGreaterThan(1_000);
    r.answered(full);
    expect(r.wait).toBeGreaterThan(1_000);
    r.answered(full);
    expect(r.wait).toBeGreaterThan(800);
    for (let i = 0; i < 10; i++) r.answered(full);
    expect(r.wait).toBeLessThan(500);
  });
  it('learns nothing from a word or two, and has a limit', () => {
    const r = new Rhythm();
    const before = r.wait;
    for (let i = 0; i < 10; i++) r.answered('Upthrust, sir.');
    expect(r.wait).toBe(before);
    r.wentOn(9_000);
    expect(r.wait).toBeLessThanOrEqual(1_400);
  });
  it('scales the wait for short answers too, and leaves the unfinished ones alone', () => {
    expect(patience('Upthrust.', 450)).toBeLessThan(patience('Upthrust.', 900));
    expect(patience('The ship floats because', 450)).toBeGreaterThanOrEqual(2_000);
  });
});

describe('the running transcript', () => {
  it('counts as the same when only the last word was cut short', () => {
    expect(sameAnswer('Raise the alarm and tell the officer on wat', 'Raise the alarm, and tell the officer on watch.')).toBe(true);
    expect(sameAnswer('it feels cold', 'It feels cold.')).toBe(true);
  });
  it('does not when a word was added or changed', () => {
    for (const [a, b] of [['it is lighter than a', 'It is lighter than a stone.'], ['it is safe', 'It is unsafe.'], ['pressure increases with debt', 'Pressure increases with depth.'], ['', 'Yes.']]) expect(sameAnswer(a!, b!), b).toBe(false);
  });
});

describe('what was said', () => {
  it('spots a request to repeat, not an answer about repeating', () => {
    for (const t of ['Could you repeat that?', 'Sorry sir, I did not hear the question.', 'phir se boliye', 'फिर से बोलिए', 'Can you say that again please']) expect(isRepeatRequest(t), t).toBe(true);
    for (const t of ['I would say that safety comes first.', 'I repeat the drill every week so that everyone on board knows their muster station and duties well.', '']) expect(isRepeatRequest(t), t).toBe(false);
  });
  it('spots a request to clarify or explain the question, without catching real answers', () => {
    for (const t of [
      'Please clarify more.',
      'Can you explain it to me?',
      'Could you explain the question?',
      'What do you mean by that?',
      "Sorry, I didn't understand the question.",
      'Could you rephrase that please?',
      'Samajh nahi aaya, thoda aur explain kijiye.',
      'समझा दीजिए थोड़ा।',
    ]) expect(isClarificationRequest(t), t).toBe(true);
    for (const t of [
      'Let me explain why a steel ship floats on water.',
      'I would explain the fire drill procedure to the new cadet.',
      'That explains why pressure rises with depth.',
      'It floats because the ship displaces water equal to its own weight.',
      '',
    ]) expect(isClarificationRequest(t), t).toBe(false);
  });
  it('tells a nod from an answer', () => {
    for (const t of ['Okay sir.', 'Yes.', 'Hmm', 'Haan ji', 'हाँ जी']) expect(isNod(t), t).toBe(true);
    for (const t of ['Yes, because of upthrust', 'No', 'Archimedes', '']) expect(isNod(t), t).toBe(false);
  });
  it('drops our own question coming back through the speakers', () => {
    const q = 'Why does a steel ship float when a steel bolt sinks?';
    expect(isEcho('a steel ship float when a steel bolt sinks', q)).toBe(true);
    expect(isEcho('A ship is hollow, so it pushes aside a lot of water before it sinks', q)).toBe(false);
  });
});
