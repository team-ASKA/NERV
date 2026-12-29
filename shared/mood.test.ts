import { describe, expect, it } from 'vitest';
import { FACE_PARTS, MoodReader, SIGNS, extraPatience, mannerFor, usualFrom, type FacePart, type Look, type Mood, type Tone, type Usual } from './mood';

/** What somebody says when they are as they always are. */
const PLAIN = 'The bow is the front of the ship and the stern is the back, and the port side is on the left when you look forward.';
const REST: Record<FacePart, number> = { smile: 0.05, stretch: 0.012, press: 0.07, frown: 0.002, worry: 0.15, brows: 0.12, lowered: 0.06, squint: 0.28, wide: 0.012, chin: 0.03 };
const face = (o: Partial<Record<FacePart, number>> = {}, looks = 12): Look => ({ looks, parts: FACE_PARTS.map((p) => o[p] ?? REST[p]) });
const voice = (o: Partial<Tone> = {}): Tone => ({ ms: 4_000, pitch: 16, moves: 2, tilt: -13, ...o });

interface Said {
  text?: string;
  voice?: Partial<Tone> | null;
  face?: Partial<Record<FacePart, number>> | null;
  /** Milliseconds before the first word. */
  delay?: number;
  /** The share of silence in the answer. */
  still?: number;
}
/** One whole answer of about nine seconds. */
function answer(r: MoodReader, s: Said = {}): Mood {
  const { text = PLAIN, delay = 1_300, still = 0.27 } = s;
  const from = 100_000 + delay;
  r.asked(100_000);
  if (s.voice !== null) r.tone(voice(s.voice));
  if (s.face !== null) r.face(face(s.face ?? {}));
  const half = (9_000 * (1 - still)) / 2;
  r.spoke(from, from + half);
  r.spoke(from + 9_000 - half, from + 9_000);
  r.taken();
  return r.read(text);
}
/** Somebody who has given a few ordinary answers. */
function known(usual: Usual = {}, own: Said = {}, answers = 4): MoodReader {
  const r = new MoodReader(usual);
  for (let i = 0; i < answers; i++) {
    answer(r, own);
    r.keep(own.text ?? PLAIN);
  }
  return r;
}

describe('how an answer comes across', () => {
  it('is as usual when nothing stands out', () => {
    expect(answer(new MoodReader())).toMatchObject({ kind: 'even' });
    expect(answer(known())).toMatchObject({ kind: 'even', why: [] });
  });

  it('hears a voice that comes alive', () => {
    const m = answer(known(), { voice: { pitch: 18.6, moves: 3.1, tilt: -9.5 }, face: { smile: 0.35 } });
    expect(m.kind).toBe('keen');
    expect(m.why).toEqual(expect.arrayContaining(['lively', 'smile']));
    expect(m.energy).toBeGreaterThan(0.5);
  });

  it('hears a tight, high voice as nervous, more so with a worried face or a word about it', () => {
    const tight = { voice: { pitch: 19.5, moves: 1.4, tilt: -13 }, face: { wide: 0.04, frown: 0.03, brows: 0.05 } };
    expect(answer(known(), { ...tight, text: 'Sorry sir, can I start again, the bow is the front.' })).toMatchObject({ kind: 'tense', why: expect.arrayContaining(['high', 'sorry']) });
    const m = answer(known(), { text: 'Sorry, I am very nervous. The bow is the front.' });
    expect(m.kind).toBe('tense');
    expect(m.calm).toBeLessThan(0);
  });

  it('hears doubt in the words, the pauses and the wait', () => {
    const m = answer(known(), { text: 'Maybe the bow is the front, I think, or something like that, I am not sure.', delay: 5_500, still: 0.55 });
    expect(m.kind).toBe('unsure');
    expect(m.why[0]).toBe('hedges');
    expect(m.why).toContain('pauses');
    expect(m.sureness).toBeLessThan(-0.4);
    expect(answer(known(), { text: 'I do not know sir.' })).toMatchObject({ kind: 'unsure', why: expect.arrayContaining(['blank']) });
    expect(answer(known(), { text: 'Sir pata nahi, shayad the front side.' }).kind).toBe('unsure');
  });

  it('hears somebody who is sure of it', () => {
    const m = answer(known(), { text: 'It is definitely the front. I am sure about that, the bow is the front and the stern is the back, of course.', delay: 350, still: 0.1 });
    expect(m).toMatchObject({ kind: 'sure', why: expect.arrayContaining(['certain']) });
    expect(m.sureness).toBeGreaterThan(0.4);
    // Also without such words: at once, and without a break.
    expect(answer(known(), { delay: 400, still: 0.06 })).toMatchObject({ kind: 'sure', why: ['fluent', 'quick'] });
    // Someone who always answers like that is simply as usual.
    const own = { delay: 400, still: 0.06 };
    expect(answer(known({}, own, 8), own).kind).toBe('even');
  });

  it('hears somebody who has lost interest', () => {
    const m = answer(known(), { text: 'Nothing much, just like that.', voice: { pitch: 13.6, moves: 1.4, tilt: -16.5 }, face: { smile: 0.01, brows: 0.04 } });
    expect(m.kind).toBe('flat');
    expect(m.energy).toBeLessThan(-0.4);
  });

  it('takes the opposite for what it is', () => {
    expect(answer(known(), { text: 'It was not interesting and I did not really enjoy the visit, the engine room was closed and we went back home early in the bus.' }).kind).not.toBe('keen');
  });

  it('believes enthusiastic words when the voice goes with them, and not when they sound learnt by heart', () => {
    const text = 'I loved that visit, the engine room was amazing and I always wanted to see how a crankshaft turns, it was so interesting to me.';
    expect(answer(known(), { text, voice: { pitch: 17, moves: 2.4, tilt: -12 }, face: { smile: 0.1 } })).toMatchObject({ kind: 'keen', why: expect.arrayContaining(['eager']) });
    expect(answer(known(), { text }).kind).not.toBe('keen');
  });

  it('tells apart the reasons for having no answer', () => {
    const text = 'I do not know sir.';
    expect(answer(known(), { text }).kind).toBe('unsure');
    expect(answer(known(), { text, voice: { pitch: 20, moves: 1.4, tilt: -13 }, face: { wide: 0.05, frown: 0.03, brows: 0.04 } }).kind).toBe('tense');
    expect(answer(known(), { text, voice: { pitch: 13.4, moves: 1.3, tilt: -17 }, face: { smile: 0, brows: 0.04 } }).kind).toBe('flat');
  });

  it('does not make a doubter of someone for a single "I think" in a long answer', () => {
    const long = `${PLAIN} ${PLAIN} I think the draught is the depth of the ship under the water. ${PLAIN}`;
    expect(answer(known(), { text: long }).kind).toBe('even');
  });

  it('gives at most three reasons, and has words for each', () => {
    const m = answer(known(), { text: 'I love it, it is so interesting, I am really excited about engines and I always wanted to work on one, it is fascinating.', voice: { pitch: 18.6, moves: 3.1, tilt: -9.5 }, face: { smile: 0.4 }, delay: 300, still: 0.08 });
    expect(m.kind).toBe('keen');
    expect(m.why).toHaveLength(3);
    for (const w of m.why) expect(SIGNS[w]).toBeTruthy();
  });

  it('keeps every number where it belongs', () => {
    const wild: Said[] = [{ voice: { pitch: 60, moves: 9, tilt: 20 } }, { voice: { pitch: -20, moves: 0, tilt: -60 } }, { text: 'maybe '.repeat(300) }, { text: '' }, { delay: 0, still: 0.99 }, { face: Object.fromEntries(FACE_PARTS.map((p) => [p, 1])) }];
    for (const w of wild) {
      const m = answer(known(), w);
      for (const v of [m.energy, m.sureness, m.calm]) expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(m.trust).toBeGreaterThan(0);
      expect(m.trust).toBeLessThanOrEqual(1);
    }
  });
});

describe('against how the same person usually is', () => {
  it('does not take a high voice for nerves, or a serious face for worry', () => {
    // A girl's voice, an octave above, and a face that always looks concerned.
    const own: Said = { voice: { pitch: 26, moves: 2.6, tilt: -10 }, face: { worry: 0.5, brows: 0.4, frown: 0.01 } };
    expect(answer(new MoodReader(), own).kind).toBe('even');
    expect(answer(known({}, own), own).kind).toBe('even');
    // For somebody with a deep voice the same sound would be something else.
    expect(answer(known(), own).kind).not.toBe('even');
  });

  it('notices the same change in a high voice and in a deep one', () => {
    for (const pitch of [9, 16, 26]) {
      const r = known({}, { voice: { pitch } });
      expect(answer(r, { voice: { pitch: pitch + 2.6, moves: 3.1, tilt: -9.5 }, face: { smile: 0.35 } }).kind).toBe('keen');
    }
  });

  it('follows somebody who warms up', () => {
    const r = known();
    const warm: Said = { voice: { pitch: 17.2, moves: 2.5, tilt: -11 } };
    const first = answer(r, warm).energy;
    r.keep(PLAIN);
    for (let i = 0; i < 12; i++) {
      answer(r, warm);
      r.keep(PLAIN);
    }
    expect(Math.abs(answer(r, warm).energy)).toBeLessThan(first / 2);
  });

  it('learns less from an unusual answer than from an ordinary one', () => {
    const change = (text: string, v: Partial<Tone>) => {
      const r = known();
      const before = r.usual.pitch![1];
      answer(r, { text, voice: v });
      r.keep(text);
      return Math.abs(r.usual.pitch![1] - before);
    };
    const excited = 'I loved that visit, the engine room was amazing and I always wanted to see it, it was so interesting to me and to my brother.';
    expect(change(excited, { pitch: 18, moves: 3, tilt: -10 })).toBeLessThan(change(PLAIN, { pitch: 18 }));
  });

  it('remembers less on another day, and never trusts what it is given', () => {
    const r = known({}, {}, 12);
    expect(r.usual.pitch![0]).toBeGreaterThan(8);
    const later = usualFrom(JSON.parse(JSON.stringify(r.usual)));
    expect(later.pitch![0]).toBe(4);
    expect(later.pitch![1]).toBeCloseTo(16, 1);
    expect(usualFrom(null)).toEqual({});
    expect(usualFrom('x')).toEqual({});
    expect(usualFrom({ pitch: [3, 'x'], moves: [-1, 2], tilt: 4, smile: [2, 0.1], somebody: [3, 3] })).toEqual({ smile: [2, 0.1] });
  });
});

describe('putting one answer together', () => {
  const loud: Partial<Tone> = { pitch: 21, moves: 4.5, tilt: -6 };

  it('drops what turned out to be a cough, and keeps what came before it', () => {
    const r = known();
    const plain = answer(r);
    r.tone(voice(loud));
    r.spoke(112_000, 112_400);
    expect(r.read(PLAIN).energy).toBeGreaterThan(plain.energy);
    r.unsaid();
    expect(r.read(PLAIN)).toEqual(plain);
  });

  it('drops a stretch without words, wherever it was', () => {
    const r = known();
    r.asked(100_000);
    r.tone(voice(loud));
    const cough = r.spoke(100_400, 100_900);
    r.tone(voice());
    r.face(face());
    r.spoke(101_300, 106_000);
    r.taken();
    const with_ = r.read(PLAIN);
    r.wordless(cough);
    r.wordless(cough);
    const without = r.read(PLAIN);
    expect(with_.energy).toBeGreaterThan(without.energy + 0.2);
    expect(without.kind).toBe('even');
    // And what is kept is the answer alone.
    r.keep(PLAIN);
    expect(r.usual.pitch![1]).toBeCloseTo(16, 1);
  });

  it('believes "I am not sure" from somebody who began at once', () => {
    const quick = { delay: 150, still: 0.2 };
    expect(answer(known(), { text: 'Maybe the water pushes it, or something like that, but I am not sure about it.', ...quick }).kind).toBe('unsure');
    // One such word in a long answer is a manner of speaking.
    expect(answer(known(), { text: `${PLAIN} ${PLAIN} ${PLAIN} It is called the draught or something like that. ${PLAIN}`, ...quick }).kind).not.toBe('unsure');
  });

  it('leaves what came after the answer for the next one', () => {
    const r = known();
    answer(r);
    r.tone(voice(loud));
    r.spoke(112_000, 116_000);
    r.keep(PLAIN);
    expect(r.read('Oh and it is fun').energy).toBeGreaterThan(0.3);
  });

  it('goes on with an answer that was not finished', () => {
    const r = known();
    answer(r);
    r.goesOn();
    r.tone(voice(loud));
    r.spoke(112_000, 116_000);
    r.unsaid();
    // Nothing had been taken any more, so nothing is left.
    expect(r.read('')).toMatchObject({ kind: 'even', energy: 0, sureness: 0, calm: 0 });
  });

  it('counts no wait when the question was still being asked', () => {
    const r = known();
    r.spoke(90_000, 91_000);
    r.asked(100_000);
    r.spoke(130_000, 131_000);
    r.taken();
    expect(r.read('The front.').why).not.toContain('slow');
  });

  it('reads typed answers by their words alone, and takes nobody for bored because they type little', () => {
    const r = known();
    expect(r.read('Heat, fuel and oxygen.')).toMatchObject({ kind: 'even' });
    expect(r.read('Maybe heat, I am not sure, I forgot.').kind).toBe('unsure');
  });

  it('does not jump to another word for a small difference', () => {
    const r = known();
    const kinds: string[] = [];
    for (let i = 0; i < 12; i++) {
      // A little to and fro around the border between two moods.
      const m = answer(r, { voice: { pitch: 17.3 + (i % 2 ? 0.12 : -0.12), moves: 2.55, tilt: -11 } });
      kinds.push(m.kind);
      r.unsaid();
      r.goesOn();
      r.unsaid();
    }
    expect(new Set(kinds).size).toBe(1);
  });

  it('cannot be thrown off by a broken look at the face', () => {
    const r = known();
    r.face({ looks: 0, parts: FACE_PARTS.map(() => 1) });
    r.face({ looks: 3, parts: [1, 2] });
    expect(r.read(PLAIN).why).not.toContain('smile');
  });
});

it('changes the interviewer\'s voice and patience only where it helps', () => {
  const m = (kind: Mood['kind']): Mood => ({ kind, trust: 0.6, energy: 0, sureness: 0, calm: 0, why: [] });
  expect(mannerFor(null)).toBeNull();
  expect(mannerFor(m('even'))).toBeNull();
  expect(mannerFor(m('tense'))!.pace).toBeLessThan(1);
  expect(mannerFor(m('keen'))!.pace).toBeGreaterThan(1);
  expect([null, m('even'), m('keen')].map(extraPatience)).toEqual([0, 0, 0]);
  expect(extraPatience(m('unsure'))).toBeGreaterThan(0);
});
