/** The page's half of a round against the real server, with a pretend microphone and loudspeaker. */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { AdpcmEncoder } from '../../shared/adpcm';
import { FACE_PARTS, type Tone } from '../../shared/mood';
import type { Panelist } from '../../shared/panel';
import type { Round } from '../../shared/rounds';
import { sql } from '../../server/db/index';
import { Conversation } from '../../server/voice/conversation';
import { makeInstitute, makeWorld, wait, SITE, type Person, type World } from '../../server/test/harness';
import type { Socket } from './line';
import { Room, type RoomOptions, type Voice } from './room';

let w: World;
let p: Person;
let at: string;
beforeAll(async () => {
  w = await makeWorld();
  const { students } = await makeInstitute(w, await w.admin(), { name: 'Room Academy', students: 1, daily: 10 });
  p = students[0]!.person;
  at = await w.address();
}, 60_000);
afterAll(() => w.close());
beforeEach(async () => {
  w.s.limiter.clear();
  await w.db.run(sql`delete from interviews`);
  w.model.says = '[N] Good.';
  w.speech.heard.length = 0;
});

/** Plays as fast as it is told to, and remembers what it was asked to do. */
class Speaker implements Voice {
  on = { first: (_id: number, _at: number): void => undefined, played: (_id: number): void => undefined, by: (_id: number, _by: Panelist, _opens: boolean): void => undefined };
  log: string[] = [];
  /** How long each utterance takes to play. */
  lasts = 5;
  private id = -1;
  private held = false;
  private sounding = false;
  private ended = false;
  begin(id: number, held: boolean) {
    this.id = id;
    this.held = held;
    this.sounding = false;
    this.ended = false;
    this.log.push(`begin ${id}${held ? ' held' : ''}`);
  }
  play(m: Uint8Array) {
    if (m[0] === (this.id & 255)) this.go();
  }
  say() {
    this.go();
  }
  mark(id: number, by: Panelist, opens = false) {
    if (id === this.id) this.on.by(id, by, opens);
  }
  private go() {
    if (this.sounding || this.held) return;
    this.sounding = true;
    this.on.first(this.id, performance.now());
    if (this.ended) this.end(this.id);
  }
  end(id: number) {
    this.ended = true;
    setTimeout(() => {
      if (this.id === id && !this.held && this.sounding) this.on.played(id);
    }, this.lasts);
  }
  hold(id: number) {
    this.held = true;
    this.log.push(`hold ${id}`);
  }
  carryOn(id: number) {
    this.held = false;
    this.log.push(`carry on ${id}`);
    this.sounding = false;
    this.go();
  }
  drop(id: number) {
    this.log.push(`drop ${id}`);
    this.id = -1;
  }
  clear() {
    this.id = -1;
  }
}

const DONE = 'Because the upthrust from the water equals the weight of the ship, so it stays afloat.';
let rooms: Room[] = [];
let sockets: WebSocket[] = [];
/** Connections that look fine and carry nothing, as when a phone loses its network. */
const mute = new Set<WebSocket>();
afterEach(() => {
  for (const r of rooms) r.close();
  rooms = [];
  sockets = [];
});

async function enter(o: Partial<RoomOptions> = {}): Promise<{ room: Room; voice: Speaker; id: string; until: (fits: () => boolean, ms?: number) => Promise<void> }> {
  const r = await p.post('/interviews', { kind: 'drill', replace: true });
  const { id, plan } = r.body.interview as { id: string; plan: { rounds: Array<{ round: Round }> } };
  const voice = new Speaker();
  const room = new Room({
    url: `ws://${at}/api/v1/voice?interview=${id}`, round: plan.rounds[0]!.round, title: 'Round', voice, typed: false,
    connect: (url) => {
      const ws = new WebSocket(url, { headers: { cookie: p.cookie, origin: SITE } });
      sockets.push(ws);
      const send = ws.send.bind(ws) as (d: unknown) => void;
      ws.send = ((d: unknown) => (mute.has(ws) ? undefined : send(d))) as WebSocket['send'];
      return ws as unknown as Socket;
    },
    ...o,
  });
  rooms.push(room);
  const until = async (fits: () => boolean, ms = 6_000) => {
    const end = Date.now() + ms;
    while (!fits()) {
      if (Date.now() > end) throw new Error(`still ${JSON.stringify(room.view)} ${voice.log.join(', ')}`);
      await wait(5);
    }
  };
  return { room, voice, id, until };
}
const encoder = new AdpcmEncoder();
const speak = (room: Room, frames = 8) => {
  room.start();
  for (let i = 0; i < frames; i++) room.sound(encoder.encode(new Int16Array(512)));
};

/** What goes over this connection about voice and face, from now on. */
function signsOn(ws: WebSocket): unknown[] {
  const out: unknown[] = [];
  const send = ws.send.bind(ws) as (d: unknown) => void;
  ws.send = ((d: unknown) => {
    if (typeof d === 'string' && d.includes('"signs"')) out.push(JSON.parse(d));
    send(d);
  }) as WebSocket['send'];
  return out;
}

describe('a round on the page', () => {
  it('goes from question to spoken answer to the next question', async () => {
    const { room, voice, until } = await enter();
    expect(room.view).toMatchObject({ state: 'opening', floor: 'nobody' });
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    expect(room.view).toMatchObject({ state: 'live', questions: 5, saying: null });
    expect(room.view.question.length).toBeGreaterThan(10);
    expect(room.view.turns).toHaveLength(1);

    w.speech.heard.push(DONE);
    speak(room);
    expect(room.view.talking).toBe(true);
    await until(() => room.view.hearing.startsWith('Because the'));
    room.stop(220);
    expect(room.view.talking).toBe(false);
    await until(() => room.view.turns.length === 2);
    expect(room.view.turns[1]).toMatchObject({ role: 'candidate', text: DONE });
    expect(room.view.hearing).toBe('');
    // The words appear when they are heard, not before.
    await until(() => room.view.floor === 'them');
    expect(room.view.saying?.remark).toBe('Good.');
    await until(() => room.view.at === firstAt + 1 && room.view.floor === 'you');
    // What was said about the last answer, and what is asked now, never run into one another.
    expect(room.view.remark).toBe('Good.');
    expect(room.view.question).not.toMatch(/Good\.|Let me ask you about something else|Let's begin/);
    expect(room.view.turns[2]!.text).toContain(room.view.question);
    expect(voice.log).toEqual(['begin 1', 'begin 2']);
    // The time from their last word to the first sound went on the record.
    const t = await w.db.one<{ timing: { gap: number } }>(sql`select timing from interview_turns where id = ${room.view.turns[2]!.id}`);
    expect(t!.timing.gap).toBeGreaterThan(400);
    expect(t!.timing.gap).toBeLessThan(1_500);
  });

  it('gives the floor back to a student who was not finished', async () => {
    const { room, voice, until } = await enter();
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    voice.lasts = 3_000;
    w.speech.heard.push(DONE, 'and also because of Archimedes principle.');
    speak(room);
    room.stop(220);
    await until(() => room.view.floor === 'them');
    speak(room);
    expect(voice.log[voice.log.length - 1]).toBe('hold 2');
    room.stop(220);
    await until(() => voice.log.includes('drop 2'));
    await until(() => room.view.turns[1]?.text === `${DONE} and also because of Archimedes principle.`);
    voice.lasts = 5;
    await until(() => room.view.at === firstAt + 1 && room.view.turns.length === 3);
  });

  it('carries on after a cough, and stops trusting a microphone that hears the speakers', async () => {
    const { room, voice, until } = await enter();
    await until(() => room.view.floor === 'you');
    voice.lasts = 3_000;
    w.speech.heard.push(DONE, '');
    speak(room);
    room.stop(220);
    await until(() => room.view.floor === 'them');
    speak(room, 2);
    room.stop(220);
    await until(() => voice.log.includes('carry on 2'));
    expect(voice.log.filter((l) => l.startsWith('hold'))).toHaveLength(1);
    // Once more, and it is the speakers.
    (room as unknown as { falseAlarms: number }).falseAlarms = 2;
    speak(room, 2);
    expect(voice.log.filter((l) => l.startsWith('hold'))).toHaveLength(1);
    room.stop(220);
  });

  it('comes back after a lost connection with what was said meanwhile, without asking again', async () => {
    const { room, voice, until } = await enter();
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    await wait(30);
    const question = room.view.turns[0]!.text;
    w.speech.heard.push('Because the upthrust from the water', 'equals the weight of the ship, so it stays afloat.');
    speak(room, 20);
    await until(() => room.view.hearing !== '');
    sockets[0]!.terminate();
    await until(() => room.view.state === 'away');
    expect(room.view.notice).toMatch(/Connection lost/);
    // Still talking while the line is down.
    speak(room, 20);
    room.stop(220);
    await until(() => room.view.state === 'live');
    expect(room.view.notice).toBeNull();
    await until(() => room.view.turns.length >= 2);
    expect(room.view.turns[1]!.text).toBe('Because the upthrust from the water equals the weight of the ship, so it stays afloat.');
    expect(room.view.turns[0]!.text).toBe(question);
    // One question before the drop, and the next one after: it was not read out twice.
    await until(() => room.view.at === firstAt + 1);
    expect(voice.log.filter((l) => l.startsWith('begin'))).toHaveLength(2);
  });

  it('sends again exactly what a dead connection swallowed', async () => {
    const { room, until } = await enter();
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    await wait(30);
    w.speech.arrived.length = 0;
    w.speech.heard.push('Because the upthrust', 'from the water equals the weight of the ship', 'so it stays afloat.');
    speak(room, 20);
    await until(() => room.view.hearing !== '');
    // Nobody has noticed yet: this goes nowhere.
    mute.add(sockets[0]!);
    for (let i = 0; i < 15; i++) room.sound(encoder.encode(new Int16Array(512)));
    room.stop(220);
    speak(room, 12);
    (room as unknown as { line: { restart(): void } }).line.restart();
    expect(room.view.notice).toMatch(/You can finish your answer/);
    for (let i = 0; i < 5; i++) room.sound(encoder.encode(new Int16Array(512)));
    await until(() => room.view.state === 'live');
    for (let i = 0; i < 3; i++) room.sound(encoder.encode(new Int16Array(512)));
    room.stop(220);
    await until(() => room.view.turns.length >= 2);
    expect(room.view.turns[1]!.text).toBe('Because the upthrust from the water equals the weight of the ship so it stays afloat.');
    // 20 before, 15 that were swallowed, and the whole of the second stretch. Nothing twice.
    expect(w.speech.arrived.slice(0, 3)).toEqual([20, 15, 20]);
    await until(() => room.view.at === firstAt + 1);
  });

  it('says it all again when the server has forgotten everything', async () => {
    const { room, id, until } = await enter();
    await until(() => room.view.floor === 'you');
    await wait(30);
    w.speech.heard.push('lost', DONE);
    speak(room, 20);
    await until(() => room.view.hearing !== '');
    sockets[0]!.terminate();
    // As after a crash: the words were never saved.
    await until(() => room.view.state === 'away');
    await wait(100);
    await w.db.run(sql`update interview_rounds set half = null where interview_id = ${id}`);
    w.speech.arrived.length = 0;
    room.stop(220);
    await until(() => room.view.turns.length >= 2);
    expect(room.view.turns[1]!.text).toBe(DONE);
    expect(w.speech.arrived[0]).toBe(20);
  });

  /** As after a power cut: the answer the page saw being taken was never saved, and neither was anything else. */
  const cutAfterAnswer = async (room: Room, id: string, until: (fits: () => boolean) => Promise<void>, answer: () => void) => {
    const real = w.db.tx;
    w.db.tx = (() => new Promise(() => undefined)) as unknown as typeof real;
    answer();
    await until(() => room.view.turns.length === 2);
    const talk = (room as unknown as { line: { ws: Socket } }).line.ws;
    w.db.tx = real;
    // The process is gone, so nothing puts the conversation away.
    const put = vi.spyOn(Conversation.prototype, 'leave').mockResolvedValue(undefined);
    talk.close();
    await until(() => room.view.state === 'away');
    await wait(50);
    put.mockRestore();
    await w.db.run(sql`update interview_rounds set half = null where interview_id = ${id}`);
  };

  it('says an answer again that was taken but never saved', async () => {
    const { room, id, until } = await enter();
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    await wait(30);
    w.speech.heard.push(DONE, DONE);
    w.speech.arrived.length = 0;
    await cutAfterAnswer(room, id, until, () => {
      speak(room, 20);
      room.stop(220);
    });
    await until(() => room.view.state === 'live');
    // It is open again, so it is not shown as given.
    expect(room.view.turns).toHaveLength(1);
    await until(() => room.view.at === firstAt + 1);
    expect(w.speech.arrived).toEqual([20, 20]);
    expect(room.view.turns.map((t) => t.text)).toEqual([expect.any(String), DONE, expect.stringContaining(room.view.question)]);
    const kept = await w.db.many<{ id: string; text: string }>(sql`select id, text from interview_turns where interview_id = ${id} order by seq`);
    expect(kept).toEqual(room.view.turns.map((t) => ({ id: t.id, text: t.text })));
  });

  it('sends a typed answer again that was taken but never saved', async () => {
    const { room, id, until } = await enter({ typed: true });
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    await wait(30);
    await cutAfterAnswer(room, id, until, () => room.type(DONE));
    await until(() => room.view.at === firstAt + 1);
    const kept = await w.db.many<{ id: string; text: string }>(sql`select id, text from interview_turns where interview_id = ${id} order by seq`);
    expect(kept).toEqual(room.view.turns.map((t) => ({ id: t.id, text: t.text })));
    expect(kept[1]!.text).toBe(DONE);
  });

  it('keeps what was said while the line was down, also when the round is ended before it is back', async () => {
    const { room, id, until } = await enter();
    await until(() => room.view.floor === 'you');
    await wait(30);
    sockets[0]!.terminate();
    await until(() => room.view.state === 'away');
    w.speech.heard.push(DONE);
    speak(room, 20);
    room.stop(220);
    room.finish();
    await until(() => room.view.state === 'over');
    const kept = await w.db.many<{ text: string }>(sql`select text from interview_turns where interview_id = ${id} and role = 'candidate'`);
    expect(kept).toEqual([{ text: DONE }]);
  });

  it('goes on without sound when a typed answer was saved and only the news of it was lost', async () => {
    const { room, until } = await enter({ voice: null, typed: true });
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    await wait(30);
    // The connection goes the moment the answer is taken.
    const stop = room.subscribe(() => {
      if (room.view.turns.length < 2) return;
      stop();
      sockets[0]!.terminate();
    });
    room.type(DONE);
    await until(() => room.view.state === 'away');
    await until(() => room.view.at === firstAt + 1 && room.view.floor === 'you' && room.view.state === 'live');
    room.type(DONE);
    await until(() => room.view.at === firstAt + 2 && room.view.floor === 'you');
  });

  it('is finished by typing, and sends a typed answer again after a drop', async () => {
    const { room, id, until } = await enter({ typed: true });
    const over = () => room.view.state === 'over';
    for (let n = 1; n <= 40 && !over(); n++) {
      await until(() => over() || (room.view.turns[room.view.turns.length - 1]?.role === 'interviewer' && room.view.state === 'live'));
      if (over()) break;
      const before = room.view.turns.length;
      if (n === 2) sockets[0]!.terminate();
      room.type(DONE);
      await until(() => room.view.turns.length > before);
    }
    await until(() => room.view.state === 'over');
    expect(room.view.next).toBeNull();
    const [row] = await w.db.many<{ status: string; n: number }>(sql`select i.status, count(*)::int as n from interviews i join interview_turns t on t.interview_id = i.id where i.id = ${id} and t.role = 'candidate' group by i.status`);
    expect(row!.status).toBe('complete');
    expect(row!.n).toBe(room.view.turns.filter((t) => t.role === 'candidate').length);
  }, 30_000);

  it('tells how the student comes across, only while they speak, and shows what the interviewer makes of it', async () => {
    const { room, until } = await enter();
    await until(() => room.view.floor === 'you');
    if (room.view.at === 0) {
      room.type('My name is Asha and I am preparing for the DNS course.');
      await until(() => room.view.at === 1 && room.view.floor === 'you');
    }
    const baseTurns = room.view.turns.length;
    const wire = signsOn(sockets[0]!);
    const tone: Tone = { ms: 3_000, pitch: 19, moves: 3.4, tilt: -8.5 };
    const face = (smile: number) => FACE_PARTS.map((part) => (part === 'smile' ? smile : 0.05));
    // Listening and thinking say something else.
    room.look(face(1));
    w.speech.heard.push(DONE);
    w.model.says = '[D] I like that. And in salt water?';
    speak(room);
    room.look(face(0.3));
    room.look(face(0.5));
    room.look([1, 2, 3]);
    room.tone(tone);
    await until(() => room.view.mood !== null && !room.view.answered);
    expect(room.view).toMatchObject({ answered: false, purpose: null });
    room.look(face(0.6));
    room.stop(220);
    room.look(face(1));
    await until(() => room.view.at === 1 && room.view.turns.length === baseTurns + 2);
    expect(wire).toEqual([
      { t: 'signs', tone, face: { looks: 2, parts: expect.arrayContaining([0.4]) } },
      { t: 'signs', tone: null, face: { looks: 1, parts: expect.arrayContaining([0.6]) } },
    ]);
    expect(room.view).toMatchObject({ mood: { kind: 'keen' }, answered: true, purpose: 'deeper', followUp: true, remark: 'I like that.', question: 'And in salt water?' });
    // Something new to go by: the interviewer has not reacted to it yet.
    await until(() => room.view.floor === 'you');
    w.model.says = '[N] Good.';
    w.speech.heard.push(DONE);
    speak(room);
    room.tone(tone);
    await until(() => !room.view.answered);
    room.stop(220);
    await until(() => room.view.at === 2);
    expect(room.view).toMatchObject({ answered: true, purpose: null });
  });

  it('tells nothing of the kind when the student does not want it', async () => {
    const { room, until } = await enter({ moods: false });
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    const wire = signsOn(sockets[0]!);
    w.speech.heard.push(DONE);
    speak(room);
    room.look(FACE_PARTS.map(() => 0.5));
    room.tone({ ms: 3_000, pitch: 19, moves: 3, tilt: -9 });
    room.stop(220);
    await until(() => room.view.at === firstAt + 1);
    expect(wire).toEqual([]);
    expect(room.view).toMatchObject({ mood: null, answered: false });
  });

  it('works without any sound', async () => {
    const { room, until } = await enter({ voice: null, typed: true });
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    expect(room.view.turns).toHaveLength(1);
    room.type(DONE);
    await until(() => room.view.at === firstAt + 1 && room.view.floor === 'you');
  });

  it('ends at once when asked to, and stops when the interview is opened elsewhere', async () => {
    const { room, id, until } = await enter();
    await until(() => room.view.floor === 'you');
    const other = await p.line(id);
    await until(() => room.view.state === 'stopped');
    expect(room.view.why).toBe('elsewhere');
    room.retry();
    await until(() => room.view.state === 'live');
    expect((await other.gone()).code).toBe(4409);
    await until(() => room.view.floor === 'you');
    room.finish();
    await until(() => room.view.state === 'over');
  });

  it('tells what the fair play check noticed, and tells it again when the line swallowed it', async () => {
    const { room, id, until } = await enter({ typed: true, voice: null });
    await until(() => room.view.floor === 'you');
    const notes = () => w.db.many<{ kind: string; seconds: number | null }>(sql`select kind, seconds from interview_notices where interview_id = ${id} order by at_ms, kind`);
    const stored = async (n: number, fits: (r: Awaited<ReturnType<typeof notes>>) => boolean = () => true) => {
      for (let i = 0; i < 200; i++) {
        const r = await notes();
        if (r.length === n && fits(r)) return r;
        await wait(10);
      }
      throw new Error(JSON.stringify(await notes()));
    };
    const left = { id: crypto.randomUUID(), kind: 'left' as const, from: Date.now(), lasted: null };
    room.notice(left);
    room.seen('on', { watched: 5_000, seen: 4_000, faced: 3_000 });
    expect(await stored(1)).toEqual([{ kind: 'left', seconds: null }]);
    // From here on the line looks fine and carries nothing.
    mute.add(sockets[0]!);
    room.notice({ ...left, lasted: 12_000 });
    room.notice({ id: crypto.randomUUID(), kind: 'pasted', from: Date.now(), lasted: 0 });
    await wait(50);
    expect(await notes()).toHaveLength(1);
    sockets[0]!.terminate();
    await until(() => room.view.state !== 'live');
    room.seen('on', { watched: 1_000, seen: 1_000, faced: 1_000 });
    await until(() => room.view.state === 'live');
    expect((await stored(2, (r) => r.every((n) => n.seconds !== null))).map((n) => [n.kind, n.seconds]).sort()).toEqual([['left', 12], ['pasted', 0]]);
    room.seen('on', { watched: 1_000, seen: 1_000, faced: 1_000 });
    room.finish();
    await until(() => room.view.state === 'over');
    const kept = await w.db.one<{ watch: unknown }>(sql`select watch from interview_rounds where interview_id = ${id}`);
    // This drill watches only the page, so what a camera saw is nobody's business.
    expect(kept!.watch).toBeNull();
    // Confirmed once, not told for ever: a third connection has nothing left to say.
    expect(await notes()).toHaveLength(2);
  });

  it('asks whether the student may still be here when the door stays shut', async () => {
    let asked = 0;
    const { room, until } = await enter({ url: `ws://${at}/api/v1/voice?interview=nonsense`, allowed: async () => (asked++, false) });
    await until(() => room.view.state === 'stopped');
    expect(asked).toBe(1);
    expect(room.view.why).toBe('refused');
  });

  it('completes a daily drill answer with local browser speech at zero Transcribe usage', async () => {
    const { room, until } = await enter();
    await until(() => room.view.floor === 'you');
    const firstAt = room.view.at;
    w.speech.arrived.length = 0;

    room.startLocal();
    expect(room.view.talking).toBe(true);
    room.heardLocal('solas and marpol protect', false);
    await until(() => room.view.hearing === 'SOLAS and MARPOL protect');
    room.heardLocal('solas and marpol protect life and sea, because upthrust equals weight.', true);
    room.stop(220);

    await until(() => room.view.turns.length === 2);
    expect(room.view.turns[1]).toMatchObject({
      role: 'candidate',
      text: 'SOLAS and MARPOL protect life and sea, because upthrust equals weight.',
    });
    await until(() => room.view.at === firstAt + 1 && room.view.floor === 'you');
    // Amazon Transcribe was never invoked for the local-speech drill stretch.
    expect(w.speech.arrived).toEqual([]);
  });
});
