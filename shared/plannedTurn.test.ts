import { describe, expect, it } from 'vitest';
import { INTRO_PROMPT, ReplyReader, leadIn, nextMove, plannedSystemPrompt, plannedUserPrompt, type NextMove, type Purpose, type StoredTurn, askOf, remarkOf } from './plannedTurn';
import type { PlanSlot } from './learning';
import { MOODS, type Mood, type MoodKind } from './mood';

const slot = (n: number): PlanSlot => ({ questionId: `q${n}`, topicId: 't', topic: `Topic ${n}`, question: `Question ${n}?`, key: `Key ${n}`, level: 1, safety: false, reason: 'new' });
const round = { maxTurns: 4, slots: [slot(0), slot(1), slot(2)] };
const q = (s: number, kind: 'main' | 'followup' = 'main'): StoredTurn => ({ turnId: `q${s}${kind}`, seq: 0, role: 'interviewer', text: `Question ${s}?`, slot: s, kind });
const a = (s: number, text = 'It floats because the ship displaces water equal to its own weight, so upthrust balances it.'): StoredTurn => ({ turnId: `a${s}${text.length}`, seq: 0, role: 'candidate', text, slot: s, kind: null });

describe('nextMove', () => {
  it('starts with the first slot and replays an unanswered question', () => {
    expect(nextMove(round, [])).toEqual({ type: 'ask', slot: 0, mayFollowUp: false });
    expect(nextMove(round, [q(0)])).toMatchObject({ type: 'replay' });
  });
  it('opens with an introduction turn when requested, then moves cleanly to slot 0', () => {
    expect(nextMove(round, [], true, true)).toEqual({ type: 'intro' });
    const introQ: StoredTurn = { turnId: 'iq', seq: 1, role: 'interviewer', text: `Hello, good to meet you. I'm Aria. ${INTRO_PROMPT}`, slot: null, kind: null };
    const introA: StoredTurn = { turnId: 'ia', seq: 2, role: 'candidate', text: 'Good afternoon, I am Rohan from Kochi and I completed Class 12 with PCM.', slot: null, kind: null };
    expect(nextMove(round, [introQ], true, true)).toEqual({ type: 'replay', turn: introQ });
    expect(nextMove(round, [introQ, introA], true, true)).toEqual({ type: 'ask', slot: 0, mayFollowUp: false });
    expect(nextMove(round, [introQ, introA, q(0), a(0)], true, true)).toEqual({ type: 'ask', slot: 1, mayFollowUp: true });
  });
  it('uses a composed interviewer greeting without awkward filler', () => {
    for (const kind of ['drill', 'round', 'mock', 'panel', 'retake'] as const) {
      const line = leadIn(true, 'Fundamentals round', kind, 'hr');
      expect(line.toLowerCase()).not.toContain('talk to me');
      expect(line.toLowerCase()).not.toContain('make yourself comfortable');
    }
  });
  it('allows one follow-up a slot, and never at the cost of a planned question', () => {
    expect(nextMove(round, [q(0), a(0)])).toEqual({ type: 'ask', slot: 1, mayFollowUp: true });
    expect(nextMove(round, [q(0), a(0), q(0, 'followup'), a(0)])).toEqual({ type: 'ask', slot: 1, mayFollowUp: false });
    expect(nextMove(round, [q(0), a(0), q(0, 'followup'), a(0), q(1), a(1)])).toEqual({ type: 'ask', slot: 2, mayFollowUp: false });
  });
  it('moves on after two blanks', () => {
    expect(nextMove({ ...round, maxTurns: 9 }, [q(0), a(0, "I don't know"), q(1), a(1, 'no idea sir')])).toMatchObject({ slot: 2, mayFollowUp: false });
  });
  it('ends after the last planned question, or repairs a weak last answer once', () => {
    const base = [q(0), a(0), q(1), a(1), q(2)];
    expect(nextMove(round, [...base, a(2)])).toEqual({ type: 'round_over' });
    expect(nextMove(round, [...base, a(2, 'yes')])).toMatchObject({ type: 'ask', mayFollowUp: true });
    expect(nextMove(round, [...base, a(2, 'yes'), q(2, 'followup'), a(2, 'ok')])).toEqual({ type: 'round_over' });
  });
  it('stays on the same question to clarify when the student asks to clarify or explain it, without burning follow-ups', () => {
    const clarifyReq = a(0, 'Could you please clarify more?');
    expect(nextMove(round, [q(0), clarifyReq])).toEqual({ type: 'ask', slot: 1, mayFollowUp: true, clarify: true });
    // After clarifying, the student still gets their normal follow-up budget on their real answer.
    expect(nextMove(round, [q(0), clarifyReq, stay(0, 'clarify'), a(0)])).toEqual({ type: 'ask', slot: 1, mayFollowUp: true });
    // Even on the final question, asking for clarification does not end the round.
    const lastSlot = [q(0), a(0), q(1), a(1), q(2), a(2, 'Can you explain what you mean?')];
    expect(nextMove(round, lastSlot)).toEqual({ type: 'ask', slot: 3, mayFollowUp: true, clarify: true });
    // Bounded to 2 clarifications per slot so nobody can loop forever.
    const twice = [q(0), clarifyReq, stay(0, 'clarify'), clarifyReq, stay(0, 'clarify'), clarifyReq];
    expect(nextMove(round, twice)).not.toHaveProperty('clarify');
  });
});

const mood = (kind: MoodKind, why: Mood['why'] = []): Mood => ({ kind, trust: 0.7, energy: 0, sureness: 0, calm: 0, why });
const felt = (s: number, kind: MoodKind, text?: string): StoredTurn => ({ ...a(s, text), mood: mood(kind) });
const stay = (s: number, purpose: Purpose): StoredTurn => ({ ...q(s, 'followup'), purpose });

describe('nextMove and how they came across', () => {
  const three = { maxTurns: 5, slots: [slot(0), slot(1), slot(2)] };

  it('goes deeper with somebody who is keen, or sure of a good answer', () => {
    expect(nextMove(three, [q(0), felt(0, 'keen')])).toEqual({ type: 'ask', slot: 1, mayFollowUp: true, mayGoDeeper: true });
    expect(nextMove(three, [q(0), felt(0, 'sure')])).toMatchObject({ mayGoDeeper: true });
    for (const k of ['even', 'unsure', 'tense', 'flat'] as const) expect(nextMove(three, [q(0), felt(0, k)])).toEqual({ type: 'ask', slot: 1, mayFollowUp: true });
    // A few words can be the whole right answer. Many words that say little are not.
    expect(nextMove(three, [q(0), felt(0, 'sure', 'The chief engineer.')])).toMatchObject({ mayGoDeeper: true });
    expect(nextMove(three, [q(0), felt(0, 'sure', 'It is like basically the shape you know, sort of the shape')])).not.toHaveProperty('mayGoDeeper');
    expect(nextMove(three, [q(0), felt(0, 'keen', 'I do not know sir')])).not.toHaveProperty('mayGoDeeper');
  });

  it('stops after two deeper questions on a subject and three in a round', () => {
    const one = [q(0), felt(0, 'keen'), stay(0, 'deeper'), felt(0, 'keen')];
    expect(nextMove(three, one)).toMatchObject({ slot: 1, mayGoDeeper: true, mayFollowUp: false });
    const two = [...one, stay(0, 'deeper'), felt(0, 'keen')];
    expect(nextMove(three, two)).toEqual({ type: 'ask', slot: 1, mayFollowUp: false });
    // Somebody who is merely sure of it gets one, not two.
    expect(nextMove(three, [...one.slice(0, 3), felt(0, 'sure')])).not.toHaveProperty('mayGoDeeper');
    const third = [...two, q(1), felt(1, 'keen'), stay(1, 'deeper'), felt(1, 'keen')];
    expect(nextMove(three, third)).toEqual({ type: 'ask', slot: 2, mayFollowUp: false });
  });

  it('never pays for a deeper question with a second chance, or with a planned question', () => {
    // One second chance is left in this round, and it is still there after a deeper question.
    const tight = { maxTurns: 4, slots: three.slots };
    const turns = [q(0), felt(0, 'keen'), stay(0, 'deeper'), felt(0, 'even'), q(1), felt(1, 'unsure')];
    expect(nextMove(tight, turns)).toEqual({ type: 'ask', slot: 2, mayFollowUp: true });
    expect(nextMove({ ...tight, maxTurns: 3 }, turns)).toEqual({ type: 'ask', slot: 2, mayFollowUp: false });
  });

  it('goes deeper only while there is time for everything that is planned', () => {
    expect(nextMove(three, [q(0), felt(0, 'keen')], false)).toEqual({ type: 'ask', slot: 1, mayFollowUp: true });
  });

  it('helps somebody who got lost in a deeper question, once', () => {
    const lost = [q(0), felt(0, 'keen'), stay(0, 'deeper')];
    for (const t of [felt(0, 'unsure'), felt(0, 'tense'), felt(0, 'even', 'I do not know')]) expect(nextMove(three, [...lost, t])).toMatchObject({ slot: 1, mayFollowUp: true });
    expect(nextMove(three, [...lost, felt(0, 'even')])).toMatchObject({ mayFollowUp: false });
    expect(nextMove(three, [...lost, felt(0, 'unsure'), stay(0, 'hint'), felt(0, 'unsure')])).toEqual({ type: 'ask', slot: 1, mayFollowUp: false });
  });

  it('gives a keen student one more at the very end, and then stops', () => {
    const base = [q(0), a(0), q(1), a(1), q(2)];
    expect(nextMove(three, [...base, felt(2, 'keen')])).toEqual({ type: 'ask', slot: 3, mayFollowUp: false, mayGoDeeper: true });
    expect(nextMove(three, [...base, felt(2, 'even')])).toEqual({ type: 'round_over' });
    expect(nextMove(three, [...base, felt(2, 'keen'), stay(2, 'deeper'), felt(2, 'even')])).toEqual({ type: 'round_over' });
  });

  it('always comes to an end, whatever they feel and whatever the model wants', () => {
    // Every mood at every answer, and a model that stays whenever it is allowed to.
    for (const kind of MOODS) {
      const turns: StoredTurn[] = [];
      let move = nextMove(three, turns);
      for (let i = 0; move.type === 'ask' && i < 40; i++) {
        const last = turns[turns.length - 1]?.slot ?? 0;
        turns.push(move.mayGoDeeper ? stay(last, 'deeper') : move.mayFollowUp ? stay(last, 'hint') : q(move.slot));
        turns.push(felt(turns[turns.length - 1]!.slot!, kind));
        move = nextMove(three, turns);
      }
      expect(move).toEqual({ type: 'round_over' });
      expect(new Set(turns.filter((t) => t.kind === 'main').map((t) => t.slot)).size).toBe(3);
      expect(turns.filter((t) => t.role === 'interviewer').length).toBeLessThanOrEqual(three.maxTurns + 3);
    }
  });
});

describe('ReplyReader', () => {
  const read = (text: string, mayFollowUp = true) => {
    // However the stream is cut, the result is the same.
    const all = [1, 2, 3, 7, 500].map((n) => {
      const r = new ReplyReader(mayFollowUp);
      const parts = text.match(new RegExp(`[\\s\\S]{1,${n}}`, 'g')) ?? [];
      const out = parts.map((p) => r.push(p)).join('') + r.end();
      return { tag: r.tag, out: out.trim(), followedUp: r.followedUp };
    });
    for (const x of all) expect(x).toEqual(all[0]);
    return all[0];
  };
  it('strips the tag and says whether it was a follow-up', () => {
    expect(read('[F] Not quite. Why is that?')).toEqual({ tag: 'F', out: 'Not quite. Why is that?', followedUp: true });
    expect(read('[N] Good, that is right.')).toEqual({ tag: 'N', out: 'Good, that is right.', followedUp: false });
  });
  it.each(['D I love how you put that. What came next?', 'D: I love how you put that. What came next?', '(D) I love how you put that. What came next?', '[D] D I love how you put that. What came next?', '**[D]** I love how you put that. What came next?'])('never speaks a tag without its brackets: %s', (text) => {
    expect(read(text)).toEqual({ tag: 'D', out: 'I love how you put that. What came next?', followedUp: true });
  });
  it.each(['Hello again, that is right.', 'Do not worry, that is right.', 'Fine, that is right.', 'H two O is right.', 'No, but nearly.'])('leaves an ordinary beginning alone: %s', (text) => {
    expect(read(text).out).toBe(text);
  });
  it('never speaks a tag in the middle of a reply', () => {
    expect(read('[N] Pressure rises with depth. [N] What is draught?')).toEqual({ tag: 'N', out: 'Pressure rises with depth.', followedUp: false });
    expect(read('[F] Close. [F] Why?')?.out).toBe('Close. Why?');
  });
  it('drops a question from a reaction, and keeps decimals whole', () => {
    expect(read('[N] Correct, about 1.025. Shall we go on?')?.out).toBe('Correct, about 1.025.');
    expect(read('[F] Correct. Why?', false)).toMatchObject({ out: 'Correct.', followedUp: false });
  });
  it('reads an untagged reply by what it did', () => {
    expect(read('Are you sure about that?')?.followedUp).toBe(true);
    expect(read('That is right.')?.followedUp).toBe(false);
    expect(read('Hi')?.out).toBe('Hi');
  });
  it('knows why the interviewer stays, and keeps it to what is allowed', () => {
    const why = (text: string, follow: boolean, deeper: boolean) => {
      const r = new ReplyReader(follow, deeper);
      const out = (r.push(text) + r.end()).trim();
      return [r.purpose, out];
    };
    expect(why('[H] The shape is right. What fills the hull?', true, false)).toEqual(['hint', 'The shape is right. What fills the hull?']);
    expect(why('[F] Not quite. Why?', true, true)).toEqual(['probe', 'Not quite. Why?']);
    expect(why('[D] I like that. Why?', true, true)).toEqual(['deeper', 'I like that. Why?']);
    expect(why('[D] I like that. Why?', false, true)).toEqual(['deeper', 'I like that. Why?']);
    // Not allowed: the question is dropped, because the next approved one follows.
    expect(why('[D] I like that. Why?', false, false)).toEqual([null, 'I like that.']);
    // Deeper was not open, so it counts as an ordinary second question.
    expect(why('[D] I like that. Why?', true, false)).toEqual(['probe', 'I like that. Why?']);
    // Only room for more: help is not what that is for.
    expect(why('[H] Think of the hull. What fills it?', false, true)).toEqual([null, 'Think of the hull.']);
    // The tag was forgotten.
    expect(why('Good. And if water comes in?', true, true)).toEqual(['deeper', 'Good. And if water comes in?']);
    expect(why('Good. That is right.', true, true)).toEqual([null, 'Good. That is right.']);
    // Clarification tag [C] and forced clarify mode stay on the same slot.
    const r1 = new ReplyReader(true, false, true);
    expect([(r1.push('[C] I mean what happens when a ship moves from fresh water to salt water. Have a go.') + r1.end()).trim(), r1.purpose]).toEqual([
      'I mean what happens when a ship moves from fresh water to salt water. Have a go.',
      'clarify',
    ]);
  });
});

const plan = { version: 1 as const, kind: 'drill' as const, week: 1, benchmark: false, style: 'standard' as const, brief: '', rounds: { core: round } };

describe('what the model is told about how they came across', () => {
  type Ask = Extract<NextMove, { type: 'ask' }>;
  const told = (turns: StoredTurn[], move?: Partial<Ask>) => plannedUserPrompt({ plan, round: 'core', turns, move: { ...(nextMove({ ...round, maxTurns: 6 }, turns) as Ask), ...move } });

  it('says it with its signs, and what came before', () => {
    const turns = [q(0), felt(0, 'even'), q(1), { ...a(1), mood: { ...mood('unsure', ['hedges', 'pauses']), also: 'tense' as const } }];
    const text = told(turns);
    expect(text).toContain('HOW THEY CAME ACROSS IN THAT ANSWER: unsure, perhaps also nervous. Signs: words like "maybe" or "I think", more pauses than usual. Before that: as usual.');
  });

  it('offers what fits: more to the keen, help to the unsure and the nervous, something to picture to the bored', () => {
    const tags = (kind: MoodKind) => (told([q(0), felt(0, kind)]).match(/^\[[A-Z]\]/gm) ?? []).join('');
    expect(tags('keen')).toBe('[D][F][N]');
    expect(tags('sure')).toBe('[D][F][N]');
    expect(tags('even')).toBe('[F][N]');
    expect(tags('unsure')).toBe('[H][N]');
    expect(tags('tense')).toBe('[H][N]');
    expect(tags('flat')).toBe('[F][N]');
    expect(told([q(0), felt(0, 'flat')])).toContain('so that they can picture it');
  });

  it('says "no hurry" to somebody nervous once, not every time', () => {
    const first = told([q(0), felt(0, 'tense')]);
    expect(first).toContain('there is no hurry');
    expect(first).toContain('"Take your time."');
    const second = told([q(0), felt(0, 'tense'), q(1), felt(1, 'tense')]);
    expect(second).toContain('do not say it again');
    expect(second).not.toContain('"Take your time."');
  });

  it('gives a hint whenever there was no answer, in the tone that fits', () => {
    const text = told([q(0), felt(0, 'tense', 'I do not know sir')]);
    expect(text).toContain('They could not answer. Start your reply with [H].');
    expect(text).toContain('a few calm words');
  });

  it('tells the model when its last question went beyond the marking points', () => {
    expect(told([q(0), felt(0, 'keen'), stay(0, 'deeper'), felt(0, 'unsure')])).toContain('went deeper than those points');
    expect(told([q(0), felt(0, 'keen')])).not.toContain('went deeper than those points');
  });

  it('is told nothing where nothing is read, and then behaves as it always did', () => {
    const text = told([q(0), a(0)]);
    expect(text).not.toContain('CAME ACROSS');
    expect(text.match(/^\[[A-Z]\]/gm)).toEqual(['[F]', '[N]']);
  });

  it('is forbidden to speak about feelings, voice or camera in every style', () => {
    for (const s of ['friendly', 'standard', 'strict'] as const) expect(plannedSystemPrompt(s)).toContain('do not mention their feelings, nerves, confidence, voice, face or camera');
  });

  it('never tells the model to lecture or explain the right answer on wrong answers', () => {
    for (const s of ['friendly', 'standard', 'strict'] as const) {
      const sys = plannedSystemPrompt(s);
      expect(sys).toContain('Never teach, lecture, correct, or explain the right answer');
      expect(sys).not.toContain('give the right point crisply');
    }
    const moveOn = told([q(0), a(0), q(0, 'followup'), a(0)], { mayFollowUp: false });
    expect(moveOn).toContain('do NOT explain or give away the right answer');
    expect(moveOn).not.toContain('give the correct point');
  });
});

it('never shows the model the next question or its key', () => {
  const text = plannedUserPrompt({ plan, round: 'core', turns: [q(0), a(0)], move: { type: 'ask', slot: 1, mayFollowUp: true } });
  expect(text).toContain('Key 0');
  expect(text).not.toContain('Question 1?');
  expect(text).not.toContain('Key 1');
});

describe('a remark and what is asked', () => {
  const both = (text: string, question?: string) => {
    const remark = remarkOf(text, question);
    return [remark, askOf(text, remark)];
  };
  it('come apart, however many sentences the question has', () => {
    expect(both('A newton is a force. Right, next question. You see smoke. What do you do?', 'You see smoke. What do you do?')).toEqual(['A newton is a force.', 'You see smoke. What do you do?']);
    expect(both('How does a ship turn?', 'How does a ship turn?')).toEqual(['', 'How does a ship turn?']);
    expect(both('It is 12.5 metres. Why so deep?')).toEqual(['It is 12.5 metres.', 'Why so deep?']);
    expect(both('Why?')).toEqual(['', 'Why?']);
  });
});
