/**
 * A whole platform for tests: the real application, routes, jobs and database,
 * with only the paid services replaced.
 *
 * Runs on the in-process database by default. Set TEST_DATABASE_URL to a
 * Postgres server where databases may be created, and every test gets its own
 * there instead. Never point it at live data.
 */

import { generateKeyPairSync, randomBytes, randomUUID, sign, type KeyObject } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import type { AskOptions, Model } from '../ai/llm.js';
import { ModelError } from '../ai/llm.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { COST, hashPassword } from '../auth/passwords.js';
import { openDb, sql, type Db } from '../db/index.js';
import { migrate } from '../db/migrate.js';
import { makeLog } from '../log.js';
import type { Mailer } from '../lib/mail.js';
import { makeServices, type App, type Services } from '../services.js';
import { SPEAK_RATE, type HearOptions, type Hearing, type SayOptions, type Speech } from '../voice/speech.js';
import { AdpcmEncoder } from '../../shared/adpcm.js';
import type { Manner } from '../../shared/mood.js';
import type { Panelist } from '../../shared/panel.js';
import type { Round } from '../../shared/rounds.js';
import type { FromBrowser, FromServer } from '../../shared/voice.js';

export const SITE = 'http://localhost:5173';
// Hundreds of sign-ins happen here, and none of them guards anything.
Object.assign(COST, { memory: 64, passes: 1 });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Says what it is told to, in small pieces. */
export class FakeModel implements Model {
  ready = true;
  says = '[N] Good.';
  down = false;
  delayMs = 0;
  warm() {}
  /** The mark for each answer, by its id in the report. */
  mark: (id: string) => number = () => 3;
  unsafe: (id: string) => boolean = () => false;
  /** What the learning agent notices. */
  observe: (said: Array<{ id: string; text: string }>) => unknown = (said) => ({
    ideas: said.map((x) => ({ answer: x.id, name: 'giving the reason', state: 'shaky', note: 'You name it, but not why.', quote: '', alsoTopic: '' })), habits: [],
  });
  /** What the coach makes of a reply. */
  verdict: (said: string) => string = () => 'right';
  readonly prompts: Array<{ system: string; user: string }> = [];

  async *stream(system: string, user: string, o: AskOptions = {}): AsyncGenerator<string, void> {
    this.prompts.push({ system, user });
    if (this.delayMs) await wait(this.delayMs);
    if (o.signal?.aborted) throw new ModelError('stopped');
    if (this.down) throw new ModelError('down');
    for (const c of this.says.match(/[\s\S]{1,4}/g) ?? []) yield c;
  }
  async json<T>(system: string, user: string, parse: (raw: unknown) => T | null) {
    this.prompts.push({ system, user });
    if (this.down) throw new ModelError('down');
    const ids = [...user.matchAll(/<answer id="([^"]+)">/g)].map((m) => m[1]!);
    const one = (id: string) => ({ mark: this.mark(id), reason: 'You gave the main point.', better: 'A fuller answer.', unsafe: this.unsafe(id) });
    const lesson = {
      idea: 'What this topic is about.', points: ['The first point.', 'The second point.', 'The third point.'], example: 'A bucket in a pond.', trap: 'Guessing.',
    };
    const said = [...user.matchAll(/<said id="([^"]+)">[\s\S]*?THEY SAID: ([\s\S]*?)\n<\/said>/g)];
    if (said.length) {
      const value = parse(this.observe(said.map(([, id, text]) => ({ id: id!, text: text! }))));
      if (value === null) throw new ModelError('Refused.');
      return { value, provider: 'fake', model: 'fake' };
    }
    const reply = /THE COACH ASKED: [\s\S]*<reply>\n([\s\S]*)\n<\/reply>/.exec(user);
    if (reply || user.includes('\nNOW: ')) {
      const value = parse(reply ? { verdict: this.verdict(reply[1]!), missing: 'You left out the reason.' } : { idea: 'giving the reason', say: 'A bucket in a pond floats.', ask: `What happens in case ${this.prompts.length}?`, keep: 'A ship floats because it pushes water aside.' });
      if (value === null) throw new ModelError('Refused.');
      return { value, provider: 'fake', model: 'fake' };
    }
    if (user.includes('\nCANDIDATES:\n')) {
      const topics = [...user.slice(user.indexOf('\nCANDIDATES:\n')).matchAll(/^- ([^\s:]+:[^\s:]+|[^\s:]+): /gm)].map((m) => m[1]!).filter((x) => x !== 'none');
      const value = parse({ brief: 'Press on the reason.', message: 'You give facts well. Next, say why.', focus: topics.slice(0, 2).map((topicId) => ({ topicId, why: 'It holds up the others.' })), pattern: { text: 'You leave out the reason.', ideas: ['i1', 'i2', 'i99'] } });
      if (value === null) throw new ModelError('Refused.');
      return { value, provider: 'fake', model: 'fake' };
    }
    const raw = ids.length
      ? { answers: ids.map((id) => ({ id, ...one(id) })), summary: 'A steady interview.', communication: 'Clear.', strengths: ['Clear.'], priorities: [{ id: ids[0], action: 'Practise.' }] }
      : one('practice');
    const value = parse(raw) ?? parse(lesson) ?? parse({ questions: [{ text: 'What does a ship’s watch keeper do first?', key: 'Checks position, traffic and orders.', level: 1 }] });
    if (value === null) throw new ModelError('The pretend model does not know this shape.');
    return { value, provider: 'fake', model: 'fake' };
  }
}

/** A hum of the right length out; whatever was arranged in. */
export class FakeSpeech implements Speech {
  ready = true;
  voiceId = (by: Panelist = 'hr') => `fake/${by}`;
  /** Who said each of them. */
  readonly speakers: Panelist[] = [];
  down = false;
  readonly spoken: string[] = [];
  /** In what manner each of them was to be spoken. */
  readonly manners: Array<Manner | null> = [];
  /** What each stretch of speech will be heard as, in order. */
  readonly heard: string[] = [];
  /** The running transcript of it: usually behind. */
  running: (text: string) => string = (text) => text.split(' ').slice(0, 2).join(' ');
  hearMs = 5;
  /** Packets of sound in each stretch. */
  readonly arrived: number[] = [];
  async *say(text: string, o: SayOptions = {}): AsyncGenerator<Buffer, void> {
    if (this.down) throw new Error('speech is down');
    this.spoken.push(text);
    this.manners.push(o.manner ?? null);
    this.speakers.push(o.by ?? 'hr');
    const words = text.split(/\s+/).length;
    for (let i = 0; i < words; i++) {
      if (o.signal?.aborted) return;
      yield Buffer.alloc((SPEAK_RATE / 10) * 2, 0x10);
    }
  }
  hear(o: HearOptions): Hearing {
    let bytes = 0;
    const at = this.arrived.push(0) - 1;
    const text = this.heard.shift() ?? '';
    return {
      push: (b) => {
        bytes += b.length;
        this.arrived[at]! += 1;
        o.onPartial?.(this.running(text));
      },
      end: async () => {
        await wait(this.hearMs);
        return bytes ? text : '';
      },
      drop: () => undefined,
    };
  }
  async warm() {}
  askAgain() {}
  close() {}
}

export interface Reply {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Record<string, unknown>;
  text: string;
}

export interface World {
  app: App;
  s: Services;
  db: Db;
  model: FakeModel;
  speech: FakeSpeech;
  mails: Array<{ to: string; subject: string; text: string }>;
  person(): Person;
  /** Runs waiting background work to the end. */
  work(): Promise<void>;
  /** Where it listens; started on first use. */
  address(): Promise<string>;
  /** Makes an administrator the way the command line does, signed in. */
  admin(): Promise<Person>;
  close(): Promise<void>;
}

async function openTestDb(): Promise<{ db: Db; drop: () => Promise<void> }> {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) {
    const db = await openDb({});
    return { db, drop: () => db.close() };
  }
  const name = `nerv_test_${randomBytes(6).toString('hex')}`;
  const { default: pg } = await import('pg');
  const run = async (q: string) => {
    const c = new pg.Client({ connectionString: base });
    await c.connect();
    try {
      await c.query(q);
    } finally {
      await c.end();
    }
  };
  await run(`create database ${name}`);
  const url = new URL(base);
  url.pathname = `/${name}`;
  const db = await openDb({ url: url.toString(), poolSize: 8 });
  return {
    db,
    drop: async () => {
      await db.close();
      await run(`drop database ${name} with (force)`);
    },
  };
}

export async function makeWorld(env: Record<string, string> = {}): Promise<World> {
  const cfg = loadConfig({ NODE_ENV: 'test', ...env });
  const log = makeLog(process.env.TEST_LOG ?? 'silent');
  const { db, drop } = await openTestDb();
  await migrate(db);
  const model = new FakeModel();
  const speech = new FakeSpeech();
  const mails: World['mails'] = [];
  const mail: Mailer = {
    on: true,
    verify: async () => undefined,
    send: async (to, subject, text) => {
      mails.push({ to, subject, text });
    },
  };
  const s = makeServices(cfg, db, log, { model, speech, mail });
  await s.content.seed();
  await s.cet.seed();
  const app = await buildApp(s);
  await app.ready();
  let at: Promise<string> | null = null;
  const world: World = {
    app, s, db, model, speech, mails,
    person: () => new Person(world),
    work: async () => void (await s.jobs.drain()),
    address: () => (at ??= app.listen({ port: 0, host: '127.0.0.1' }).then(() => `127.0.0.1:${(app.server.address() as AddressInfo).port}`)),
    admin: async () => {
      const email = `boss-${randomBytes(3).toString('hex')}@nerv.test`;
      await db.run(sql`insert into users (name, email, password_hash, platform_role) values ('Boss', ${email}, ${await hashPassword(PASSWORD)}, 'admin')`);
      const p = world.person();
      await p.signIn(email);
      return p;
    },
    close: async () => {
      await app.close();
      await s.jobs.stop();
      await s.usage.flush();
      await drop();
    },
  };
  return world;
}

export const PASSWORD = 'harbour lantern 47';
let nextIp = 1;

/** One browser. */
export class Person {
  cookie = '';
  /** Says that this browser has signed in before. Stays after signing out. */
  known = '';
  key: { publicKey: KeyObject; privateKey: KeyObject } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  readonly ip = `10.0.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;
  constructor(readonly world: World) {}

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const r = await this.world.app.inject({
      method: method as 'GET', url: path.startsWith('/healthz') || path.startsWith('/readyz') ? path : `/api/v1${path}`, remoteAddress: this.ip,
      headers: { origin: SITE, 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0', ...(this.cookie || this.known ? { cookie: [this.cookie, this.known].filter(Boolean).join('; ') } : {}), ...headers },
      ...(body === undefined ? {} : { payload: body as object }),
    });
    for (const set of [r.headers['set-cookie']].flat().filter(Boolean)) {
      const pair = String(set).split(';')[0]!;
      this[pair.startsWith('nerv_known=') ? 'known' : 'cookie'] = pair.endsWith('=') ? '' : pair;
    }
    let parsed: unknown = null;
    if (String(r.headers['content-type'] ?? '').includes('json')) parsed = JSON.parse(r.payload || 'null');
    return { status: r.statusCode, body: parsed, headers: r.headers, text: r.payload };
  }
  get = (path: string) => this.call('GET', path);
  post = (path: string, body: unknown = {}) => this.call('POST', path, body);
  patch = (path: string, body: unknown = {}) => this.call('PATCH', path, body);
  put = (path: string, body: unknown = {}) => this.call('PUT', path, body);
  delete = (path: string, body?: unknown) => this.call('DELETE', path, body);
  signIn = (login: string, password = PASSWORD) => this.post('/auth/login', { login, password });

  /** Proves this browser's key, as the page does on opening. */
  async device(key = this.key): Promise<Reply> {
    const { challenge } = (await this.post('/devices/challenge')).body as { challenge: string };
    const signature = sign('sha256', Buffer.from(challenge), { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    const { kty, crv, x, y } = key.publicKey.export({ format: 'jwk' });
    return this.post('/devices/connect', { challenge, signature, publicKey: { kty, crv, x, y }, label: 'Test phone' });
  }

  /** A second tab or browser signed in as the same person. */
  copy(): Person {
    const p = new Person(this.world);
    p.cookie = this.cookie;
    p.key = this.key;
    return p;
  }

  async line(interviewId: string): Promise<LineClient> {
    const at = await this.world.address();
    return LineClient.open(`ws://${at}/api/v1/voice?interview=${interviewId}`, { cookie: this.cookie, origin: SITE });
  }
}

/** The browser's half of the spoken interview, without a browser. */
export class LineClient {
  readonly got: FromServer[] = [];
  readonly sound = new Map<number, number>();
  closed: { code: number; reason: string } | null = null;
  /** Plays each utterance at once: `first` when it starts and `played` when it ends. */
  autoplay = true;
  private started = new Set<number>();
  private waiting: Array<() => void> = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data, binary) => {
      if (binary) {
        const id = (data as Buffer)[0]!;
        this.sound.set(id, (this.sound.get(id) ?? 0) + 1);
        if (this.autoplay) this.first(id);
      } else {
        const m = JSON.parse(String(data)) as FromServer;
        this.got.push(m);
        if (m.t === 'end' && this.autoplay) {
          this.first(m.id);
          this.send({ t: 'played', id: m.id });
        }
      }
      for (const w of this.waiting.splice(0)) w();
    });
    ws.on('close', (code, reason) => {
      this.closed = { code, reason: String(reason) };
      for (const w of this.waiting.splice(0)) w();
    });
  }
  static open(url: string, headers: Record<string, string>): Promise<LineClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, { headers });
      const c = new LineClient(ws);
      ws.once('open', () => resolve(c));
      ws.once('unexpected-response', (_q, res) => reject(new Error(`refused ${res.statusCode}`)));
      ws.once('error', reject);
    });
  }
  send(m: FromBrowser): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
  first(id: number, gap = 700): void {
    if (this.started.has(id)) return;
    this.started.add(id);
    this.send({ t: 'first', id, gap });
  }
  /** Waits for a message that fits, looking from `from` on. */
  async until<T extends FromServer['t']>(t: T, fits: (m: Extract<FromServer, { t: T }>) => boolean = () => true, from = 0, ms = 6_000): Promise<Extract<FromServer, { t: T }>> {
    const end = Date.now() + ms;
    for (;;) {
      const m = this.got.slice(from).find((x) => x.t === t && fits(x as Extract<FromServer, { t: T }>));
      if (m) return m as Extract<FromServer, { t: T }>;
      if (this.closed) throw new Error(`closed (${this.closed.code} ${this.closed.reason}) while waiting for ${t}; got ${JSON.stringify(this.got.slice(-6))}`);
      const left = end - Date.now();
      if (left <= 0) throw new Error(`no "${t}" in time; got ${JSON.stringify(this.got.slice(-8))}`);
      await Promise.race([new Promise<void>((r) => this.waiting.push(r)), wait(left)]);
    }
  }
  /** The next message of any of these types, and where it was. */
  async next(types: Array<FromServer['t']>, from: number, ms = 6_000): Promise<{ m: FromServer; at: number }> {
    const end = Date.now() + ms;
    for (;;) {
      const at = this.got.findIndex((x, i) => i >= from && types.includes(x.t));
      if (at >= 0) return { m: this.got[at]!, at: at + 1 };
      if (this.closed) throw new Error(`closed (${this.closed.code} ${this.closed.reason}) while waiting for ${types.join(' or ')}`);
      if (Date.now() > end) throw new Error(`no ${types.join(' or ')} in time; got ${JSON.stringify(this.got.slice(-8))}`);
      await Promise.race([new Promise<void>((r) => this.waiting.push(r)), wait(Math.max(1, end - Date.now()))]);
    }
  }
  /** Goes through a round by typing. */
  async typeRound(round: Round, answer: (n: number) => string = () => LONG_ANSWER): Promise<{ asked: string[]; next: string | null }> {
    let from = this.got.length;
    const asked: string[] = [];
    this.send({ t: 'start', round, typed: true });
    for (;;) {
      const { m, at } = await this.next(['asked', 'over', 'trouble'], from);
      from = at;
      if (m.t === 'trouble') throw new Error(m.message);
      if (m.t === 'over') return { asked, next: m.next };
      if (m.t !== 'asked') continue;
      asked.push(m.text);
      this.send({ t: 'type', id: randomUUID(), text: answer(asked.length) });
    }
  }
  async gone(ms = 4_000): Promise<{ code: number; reason: string }> {
    const end = Date.now() + ms;
    while (!this.closed && Date.now() < end) await wait(10);
    if (!this.closed) throw new Error('still connected');
    return this.closed;
  }
  private readonly encoder = new AdpcmEncoder();
  /** Speaks for `ms`, sending sound in 40 ms packets but without taking that long. */
  speak(ms = 200): void {
    for (let at = 0; at < ms; at += 40) this.ws.send(this.encoder.encode(new Int16Array(640)));
  }
  /** One stretch of speech followed by a short silence. `signs` is how it sounded and looked. */
  utter(hold?: number, silence = 220, signs?: Omit<Extract<FromBrowser, { t: 'signs' }>, 't'>): void {
    this.send({ t: 'voice', on: true, ...(hold === undefined ? {} : { hold }) });
    this.speak();
    if (signs) this.send({ t: 'signs', ...signs });
    this.send({ t: 'voice', on: false, silence });
  }
  close(): void {
    this.ws.close();
  }
}

export const LONG_ANSWER = 'The ship floats because it displaces water equal to its own weight, so the upthrust balances it.';

/** A whole interview, typed, with its report written. Returns the interview's id. */
export async function interview(p: Person, body: Record<string, unknown> = {}, answer?: (n: number) => string): Promise<string> {
  const r = await p.post('/interviews', { kind: 'drill', ...body });
  if (r.status !== 201) throw new Error(`start: ${r.text}`);
  const { id, plan } = r.body.interview as { id: string; plan: { rounds: Array<{ round: Round }> } };
  for (const { round } of plan.rounds) {
    const line = await p.line(id);
    await line.typeRound(round, answer);
    line.close();
    await line.gone();
  }
  await p.world.work();
  return id;
}

export const day = (offset: number): string => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
export const uuid = randomUUID;
export { wait };

/** An institute with an owner, one batch under way, and students ready to practise. */
export async function makeInstitute(w: World, boss: Person, o: { name: string; students?: number; seats?: number; daily?: number }): Promise<{ id: string; owner: Person; batchId: string; students: Array<{ person: Person; id: string; phone: string }> }> {
  const tag = o.name.toLowerCase().replace(/\W/g, '');
  const made = await boss.post('/admin/institutes', {
    name: o.name, seatLimit: o.seats ?? 40, maxDevices: 1, dailySessions: o.daily ?? 5, totalSessions: 100, ownerName: `${o.name} Owner`, ownerEmail: `owner@${tag}.test`,
  });
  if (made.status !== 201) throw new Error(`institute: ${made.text}`);
  const owner = w.person();
  const joined = await owner.post('/join', { code: made.body.owner.joinCode, password: PASSWORD });
  if (joined.status !== 200) throw new Error(`owner: ${joined.text}`);
  const batch = await owner.post('/teach/batches', { name: 'January', course: 'dns', startsOn: day(-8) });
  if (batch.status !== 201) throw new Error(`batch: ${batch.text}`);
  const batchId = batch.body.batch.id as string;
  const students = [];
  for (let i = 0; i < (o.students ?? 1); i++) {
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const add = await owner.post('/teach/students', { batchId, people: [{ name: `Student ${i + 1}`, phone, rollNo: `R${i + 1}` }] });
    if (add.status !== 201) throw new Error(`student: ${add.text}`);
    const person = w.person();
    const { id, code } = add.body.added[0];
    const j = await person.post('/join', { code, password: PASSWORD });
    if (j.status !== 200) throw new Error(`join: ${j.text}`);
    await person.post('/consent', { agreed: true, adult: true });
    const d = await person.device();
    if (d.body.status !== 'active') throw new Error(`device: ${d.text}`);
    students.push({ person, id: id as string, phone });
  }
  return { id: made.body.id as string, owner, batchId, students };
}
