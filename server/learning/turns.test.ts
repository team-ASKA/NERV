import { describe, expect, it } from 'vitest';
import { FakeModel } from '../test/harness.js';
import type { StoredTurn } from '../../shared/plannedTurn.js';
import { RoundState, respond, type Ask } from './turns.js';

const slot = (question: string) => ({ questionId: 'q', topicId: 'core.x', topic: 'x', question, key: 'k', level: 1, safety: false, reason: 'theme' });
const st = new RoundState(
  { id: 'i', course: 'dns', plan: { version: 1, kind: 'drill', week: 1, benchmark: false, style: 'standard', brief: '', rounds: { core: { maxTurns: 7, slots: [slot('First question?'), slot('Second question?')] } } } } as never,
  'core', [], new Set(),
);
const turns: StoredTurn[] = [
  { turnId: '1', seq: 1, role: 'interviewer', text: 'First question?', slot: 0, kind: 'main' },
  { turnId: '2', seq: 2, role: 'candidate', text: 'The engine keeps the ship afloat.', slot: 0, kind: null },
];
const move: Ask = { type: 'ask', slot: 1, mayFollowUp: true };
async function reply(says: string, o: { down?: boolean; move?: Ask } = {}): Promise<{ text: string; outcome: unknown }> {
  const m = new FakeModel();
  m.says = says;
  m.down = o.down ?? false;
  const g = respond(m, st, turns, o.move ?? move, {});
  let text = '';
  for (;;) {
    const r = await g.next();
    if (r.done) return { text, outcome: r.value };
    text += r.value.text;
  }
}

describe('what the interviewer says next', () => {
  it('reacts, says that something new comes, then asks the approved question exactly as written', async () => {
    const r = await reply('[N] Not quite.');
    expect(r.text).toBe('Not quite. Let me ask you about something else. Second question?');
    expect(r.outcome).toMatchObject({ type: 'said', text: 'Not quite. Let me ask you about something else. Second question?', slot: 1, kind: 'main' });
  });
  it('stays on the subject when the model follows up, and never speaks the tags', async () => {
    const r = await reply('[F] No. What pushes the ship up?');
    expect(r.outcome).toMatchObject({ kind: 'followup', slot: 0, text: 'No. What pushes the ship up?' });
  });
  it('accepts a request as a follow-up, and adds a question when there is none', async () => {
    expect((await reply('[F] That is not right. Explain why a steel hull floats.')).text).toBe('That is not right. Explain why a steel hull floats.');
    expect((await reply('[F] That is not right. Try again.')).text).toBe('That is not right. Try again.');
    expect((await reply('[F] That is not right.')).text).toBe('That is not right. Can you tell me more about that?');
  });
  it('says why it stays on the subject', async () => {
    const open: Ask = { ...move, mayGoDeeper: true };
    expect((await reply('[H] The water does push. What fills the hull?')).outcome).toMatchObject({ kind: 'followup', slot: 0, purpose: 'hint' });
    expect((await reply('[F] No. What pushes the ship up?')).outcome).toMatchObject({ kind: 'followup', purpose: 'probe' });
    expect((await reply('[D] I like that. Why?', { move: open })).outcome).toMatchObject({ kind: 'followup', slot: 0, purpose: 'deeper' });
    expect((await reply('[N] Good.', { move: open })).outcome).toMatchObject({ kind: 'main', slot: 1, purpose: null });
    // Without the model nobody is kept on a subject.
    expect((await reply('', { move: open, down: true })).outcome).toMatchObject({ kind: 'main', slot: 1 });
  });
  it('comes to the end when a last deeper question was allowed and not wanted', async () => {
    const last: Ask = { type: 'ask', slot: 2, mayFollowUp: false, mayGoDeeper: true };
    expect((await reply('[N] Good.', { move: last })).outcome).toEqual({ type: 'over' });
    expect((await reply('[D] Lovely. Why?', { move: last })).outcome).toMatchObject({ kind: 'followup', purpose: 'deeper' });
  });
  it('drops a question the model added on its own, and carries on without the model', async () => {
    expect((await reply('[N] Good. And what about the propeller?')).text).toBe('Good. Let me ask you about something else. Second question?');
    expect((await reply('', { down: true })).outcome).toMatchObject({ text: 'Second question?', degraded: true });
  });
});
