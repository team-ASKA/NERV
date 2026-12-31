/**
 * The live lines: the interview, and dictation for the practice page.
 *
 * A connection is checked like any other request when it opens, and again every
 * minute while it lasts, so pausing a student ends their call too.
 */

import type { FastifyRequest } from 'fastify';
import { Type, type Static } from 'typebox';
import { Compile } from 'typebox/compile';
import type { WebSocket } from 'ws';
import { checkGate, loadCaller, who, type Gate } from '../access.js';
import { onSessionsEnded, readToken } from '../auth/sessions.js';
import { hashToken } from '../auth/tokens.js';
import { ApiError } from '../errors.js';
import { ownInterview, type InterviewRow } from '../learning/interviews.js';
import type { App, Services } from '../services.js';
import { decodeAdpcm } from '../../shared/adpcm.js';
import { FACE_PARTS } from '../../shared/mood.js';
import { CLOSE, type FromDictation, type FromServer } from '../../shared/voice.js';
import { SEEN_THERE } from '../../shared/watch.js';
import { Uuid } from '../routes/schemas.js';
import { Conversation, type Wire } from './conversation.js';
import { HEAR_RATE, type Hearing } from './speech.js';

const Voice = Type.Union([
  Type.Object({ t: Type.Literal('voice'), on: Type.Literal(true), hold: Type.Optional(Type.Integer({ minimum: 0 })), n: Type.Optional(Type.Integer({ minimum: 0 })), local: Type.Optional(Type.Boolean()) }),
  Type.Object({ t: Type.Literal('voice'), on: Type.Literal(false), silence: Type.Number({ minimum: 0, maximum: 10_000 }) }),
]);
const Ping = Type.Object({ t: Type.Literal('ping') });
const Signs = Type.Object({
  t: Type.Literal('signs'),
  tone: Type.Union([
    Type.Object({ ms: Type.Number({ minimum: 1, maximum: 60_000 }), pitch: Type.Number({ minimum: 0, maximum: 60 }), moves: Type.Number({ minimum: 0, maximum: 24 }), tilt: Type.Number({ minimum: -90, maximum: 90 }) }),
    Type.Null(),
  ]),
  face: Type.Union([
    Type.Object({ looks: Type.Integer({ minimum: 1, maximum: 500 }), parts: Type.Array(Type.Number({ minimum: 0, maximum: 1 }), { minItems: FACE_PARTS.length, maxItems: FACE_PARTS.length }) }),
    Type.Null(),
  ]),
});
/** Milliseconds. An interview is never open for longer. */
const Span = Type.Number({ minimum: 0, maximum: 4 * 3_600_000 });
const Message = Type.Union([
  Type.Object({
    t: Type.Literal('start'),
    round: Type.Union([Type.Literal('technical'), Type.Literal('core'), Type.Literal('hr'), Type.Literal('panel')]),
    heard: Type.Optional(Type.String({ maxLength: 64 })),
    typed: Type.Optional(Type.Boolean()),
    tab: Type.Optional(Type.String({ maxLength: 64 })),
    spoken: Type.Optional(Type.Integer({ minimum: 0 })),
    moods: Type.Optional(Type.Boolean()),
  }),
  Voice,
  Type.Object({ t: Type.Literal('heard'), text: Type.String({ maxLength: 4_000 }), final: Type.Boolean() }),
  Signs,
  Type.Object({ t: Type.Literal('type'), id: Uuid, text: Type.String({ minLength: 1, maxLength: 8_000 }) }),
  Type.Object({ t: Type.Literal('first'), id: Type.Integer(), gap: Type.Union([Type.Number({ minimum: 0, maximum: 600_000 }), Type.Null()]) }),
  Type.Object({ t: Type.Literal('played'), id: Type.Integer() }),
  Type.Object({ t: Type.Literal('repeat') }),
  Type.Object({ t: Type.Literal('finish') }),
  Type.Object({ t: Type.Literal('notice'), id: Uuid, kind: Type.Union(SEEN_THERE.map((k) => Type.Literal(k))), ago: Span, lasted: Type.Union([Span, Type.Null()]) }),
  Type.Object({ t: Type.Literal('seen'), camera: Type.Union([Type.Literal('on'), Type.Literal('off'), Type.Literal('failed')]), watched: Span, seen: Span, faced: Span }),
  Ping,
]);
const DictationMessage = Type.Union([Voice, Ping]);
const message = Compile(Message);
const dictation = Compile(DictationMessage);

/** Milliseconds. An object so tests can shorten them. */
export const LINE = {
  /** The page says something every three seconds. After this much silence nobody is there. */
  dead: 10_000,
  recheck: 60_000,
  /** A page answers our goodbye at once, unless its network is gone. */
  goodbye: 1_000,
};
/** Seconds of sound that may arrive at once: what a page keeps while its connection is down, and a little more. */
const BURST = 70;
/** Connections at once, in this process. Well above a class; a stop for runaways. */
const MOST = 400;
/** The same for one person: a call, a practice answer, and a few lost ones that are not known to be dead yet. */
const MOST_EACH = 8;

export function voiceRoutes(app: App, s: Services): void {
  const { db, cfg, log } = s;
  const rooms = new Map<string, { socket: WebSocket; talk: Conversation }>();
  const liveSockets = new Set<{ userId: string; sessionId: string; socket: WebSocket }>();
  const stopListening = onSessionsEnded((userId, keepSessionId) => {
    for (const entry of liveSockets) {
      if (entry.userId === userId && entry.sessionId !== keepSessionId) {
        entry.socket.close(CLOSE.refused, 'signed in elsewhere');
      }
    }
  });
  let open = 0;
  const openBy = new Map<string, number>();
  app.addHook('preClose', async () => {
    setTimeout(() => {
      for (const c of app.websocketServer.clients) c.terminate();
    }, LINE.goodbye).unref();
  });
  // A restart waits until everyone's last words are saved.
  app.addHook('onClose', async () => {
    stopListening();
    await Promise.all([...rooms.values()].map((r) => r.talk.leave().catch((err: Error) => log.warn({ err }, 'interview not put away'))));
  });

  /**
   * What every line needs: something listening from the first moment, an end
   * when nobody is there any more, a repeated access check, and a stop for
   * whoever sends too much.
   */
  function guard(socket: WebSocket, req: FastifyRequest, gate: Gate, on: { text(m: string): void; audio(b: Buffer): void; gone(): void }): boolean {
    const caller = who(req);
    const person = caller.user.id;
    const entry = { userId: person, sessionId: caller.sessionId, socket };
    liveSockets.add(entry);
    const theirs = (openBy.get(person) ?? 0) + 1;
    openBy.set(person, theirs);
    open += 1;
    let heard = Date.now();
    // Speech arrives no faster than it is spoken, apart from catching up after a lost connection.
    let audioLeft = BURST * HEAR_RATE;
    let textLeft = 200;
    let refilled = Date.now();
    const refill = () => {
      const now = Date.now();
      const seconds = (now - refilled) / 1000;
      refilled = now;
      audioLeft = Math.min(BURST * HEAR_RATE, audioLeft + seconds * HEAR_RATE * 1.5);
      textLeft = Math.min(200, textLeft + seconds * 10);
    };
    socket.on('message', (data, binary) => {
      const b = data as Buffer;
      heard = Date.now();
      refill();
      if (binary) audioLeft -= b.length * 2;
      else textLeft -= 1;
      if (audioLeft < 0 || textLeft < 0) return socket.close(CLOSE.bad, 'too much');
      if (binary) on.audio(b);
      else on.text(b.toString('utf8'));
    });
    socket.on('error', () => socket.terminate());
    const pulse = setInterval(() => Date.now() - heard > LINE.dead && socket.terminate(), LINE.dead / 10);
    const token = readToken(cfg, req);
    const recheck = setInterval(() => {
      void (async () => {
        const found = token ? await loadCaller(db, hashToken(token)) : null;
        checkGate(gate, found?.caller ?? null, cfg);
      })().catch((err: Error) => {
        // Only a refusal ends the call. A database hiccup does not.
        if (err instanceof ApiError) socket.close(CLOSE.refused, 'access changed');
        else log.warn({ err }, 'access could not be checked again');
      });
    }, LINE.recheck);
    socket.on('close', () => {
      liveSockets.delete(entry);
      open -= 1;
      const left = openBy.get(person)! - 1;
      if (left) openBy.set(person, left);
      else openBy.delete(person);
      clearInterval(pulse);
      clearInterval(recheck);
      on.gone();
    });
    if (open > MOST || theirs > MOST_EACH) {
      socket.close(CLOSE.busy, 'busy');
      return false;
    }
    return true;
  }

  const read = <T>(check: { Check(v: unknown): v is T }, raw: string): T | null => {
    try {
      const v: unknown = JSON.parse(raw);
      return check.Check(v) ? v : null;
    } catch {
      return null;
    }
  };

  app.get('/voice', {
    websocket: true,
    config: { gate: 'learner', limit: 'voice' },
    schema: { querystring: Type.Object({ interview: Uuid }) },
  }, (socket, req) => {
    const c = who(req);
    const id = (req.query as { interview: string }).interview;
    const say = (m: FromServer) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m));
    };
    const wire: Wire = {
      send: say,
      sound: (utterance, packet) => {
        if (socket.readyState !== socket.OPEN) return;
        const b = Buffer.allocUnsafe(packet.length + 1);
        b[0] = utterance & 255;
        b.set(packet, 1);
        socket.send(b);
      },
      close: (code, reason) => socket.close(code, reason),
    };
    let talk: Conversation | null = null;
    let gone = false;
    /** Sent before the interview was loaded. */
    const early: Array<Static<typeof Message>> = [];

    const act = (m: Static<typeof Message>): void => {
      if (m.t === 'ping') return say({ t: 'pong' });
      if (!talk) {
        if (early.length < 20) early.push(m);
        return;
      }
      const t = talk;
      const wrong = (err: Error) => {
        log.error({ err }, 'interview step failed');
        say({ t: 'trouble', message: 'Something went wrong on our side. Your answers are saved.', fatal: true });
      };
      switch (m.t) {
        case 'start':
          return void t.start(m).catch(wrong);
        case 'voice':
          return m.on ? t.voiceOn(m.hold, m.n, m.local) : void t.voiceOff(m.silence).catch(wrong);
        case 'heard':
          return t.heardText(m.text, m.final);
        case 'signs':
          return t.signs(m);
        case 'type':
          return t.type(m.id, m.text);
        case 'first':
          return t.first(m.id, m.gap === null ? null : Math.round(m.gap));
        case 'played':
          return t.played(m.id);
        case 'repeat':
          return t.repeat();
        case 'finish':
          return void t.finish().catch(wrong);
        case 'notice':
          // The interview goes on without it.
          return void t.notice(m).catch((err: Error) => log.warn({ err }, 'a notice was not saved'));
        case 'seen':
          return t.seen(m);
      }
    };

    const ok = guard(socket, req, 'learner', {
      text: (raw) => {
        const m = read(message, raw);
        if (m) act(m);
        else socket.close(CLOSE.bad, 'not understood');
      },
      audio: (b) => talk?.sound(pcmOf(b), b),
      gone: () => {
        gone = true;
        const t = talk;
        if (!t) return;
        // It stays in the list until its last words are saved, so that whoever comes back waits for them.
        void t.leave().catch((err: Error) => log.warn({ err }, 'interview not put away')).finally(() => {
          if (rooms.get(id)?.talk === t) rooms.delete(id);
        });
      },
    });
    if (!ok) return;

    void (async () => {
      let i = await ownInterview(db, id, c.user.id);
      // The newest connection wins: a phone picked up again beats a tab left open.
      for (let older = rooms.get(id); older; older = rooms.get(id)) {
        await older.talk.leave();
        older.socket.close(CLOSE.takenOver, 'open somewhere else');
        if (rooms.get(id) === older) rooms.delete(id);
        i = await ownInterview(db, id, c.user.id);
      }
      if (gone) return;
      if (i.status !== 'active' || !i.plan) return socket.close(CLOSE.finished, 'finished');
      talk = new Conversation(s, i as InterviewRow, wire, { userId: c.user.id, instituteId: c.member?.institute_id ?? null });
      rooms.set(id, { socket, talk });
      for (const m of early.splice(0)) act(m);
    })().catch((err: Error) => {
      if (err instanceof ApiError) return socket.close(CLOSE.bad, 'no such interview');
      log.error({ err }, 'interview could not be opened');
      socket.close(1011, 'error');
    });
  });

  /** Speech to words, for a spoken practice answer. Nothing is kept. */
  app.get('/voice/dictate', {
    websocket: true,
    config: { gate: 'learner', limit: 'voice' },
    schema: { querystring: Type.Object({ question: Type.Optional(Type.String({ maxLength: 120 })) }) },
  }, (socket, req) => {
    const c = who(req);
    const payer = { userId: c.user.id, instituteId: c.member?.institute_id ?? null };
    const say = (m: FromDictation) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m));
    };
    let ear: Hearing | null = null;
    let samples = 0;
    const stop = async () => {
      const e = ear;
      ear = null;
      if (!e) return;
      try {
        say({ t: 'words', text: await e.end(), done: true });
      } catch (err) {
        log.warn({ err }, 'dictation failed');
        say({ t: 'words', text: '', done: true });
        say({ t: 'trouble', message: 'That could not be heard. Please say it again, or type it.', fatal: false });
      }
    };
    const ok = guard(socket, req, 'learner', {
      text: (raw) => {
        const m = read(dictation, raw);
        if (!m) return socket.close(CLOSE.bad, 'not understood');
        if (m.t === 'ping') return say({ t: 'pong' });
        if (!m.on) return void stop();
        if (ear) return;
        samples = 0;
        ear = s.speech.hear({ payer, onPartial: (text) => say({ t: 'words', text, done: false }) });
      },
      audio: (b) => {
        if (!ear) return;
        const pcm = pcmOf(b);
        samples += pcm.length / 2;
        ear.push(pcm);
        if (samples > HEAR_RATE * 120) void stop();
      },
      gone: () => {
        ear?.drop();
        ear = null;
      },
    });
    if (ok) say({ t: 'ready' });
  });
}

/** One packet from the browser as plain samples. Nonsense is silence. */
function pcmOf(packet: Buffer): Buffer {
  const pcm = decodeAdpcm(packet);
  return pcm ? Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength) : Buffer.alloc(0);
}
