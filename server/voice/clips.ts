/**
 * Recorded speech. Approved questions are always the same words, so each is
 * spoken once, stored, and played from here with no wait and no cost.
 *
 * Audio is kept as it is sent: a list of ADPCM packets of up to 200 ms.
 */

import { createHash } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { sql, type Db } from '../db/index.js';
import type { Payer } from '../lib/usage.js';
import type { Panelist } from '../../shared/panel.js';
import { AdpcmEncoder, adpcmSamples, decodeAdpcm } from '../../shared/adpcm.js';
import { SPEAK_RATE, type Speech } from './speech.js';

const PACKET_SAMPLES = SPEAK_RATE / 5;
const MEMORY_BYTES = 96 * 1024 * 1024;

/** 16 bit audio in pieces of any size, out as even packets. */
export class Packer {
  private readonly encoder = new AdpcmEncoder();
  private rest: Buffer = Buffer.alloc(0);
  constructor(private readonly samples = PACKET_SAMPLES) {}
  push(pcm: Buffer): Uint8Array[] {
    this.rest = this.rest.length ? Buffer.concat([this.rest, pcm]) : pcm;
    const out: Uint8Array[] = [];
    const size = this.samples * 2;
    while (this.rest.length >= size) {
      out.push(this.encode(this.rest.subarray(0, size)));
      this.rest = this.rest.subarray(size);
    }
    return out;
  }
  end(): Uint8Array[] {
    const b = this.rest.subarray(0, this.rest.length & ~1);
    this.rest = Buffer.alloc(0);
    return b.length ? [this.encode(b)] : [];
  }
  private encode(b: Buffer): Uint8Array {
    const pcm = new Int16Array(b.length / 2);
    for (let i = 0; i < pcm.length; i++) pcm[i] = b.readInt16LE(i * 2);
    return this.encoder.encode(pcm);
  }
}

/** Softer than this is not yet speech. */
const AUDIBLE = 300;
/** The packet from just before its first audible sample, or null when it holds none. Generated speech opens with a tenth of a second of nothing. */
export function withoutLead(packet: Uint8Array): Uint8Array | null {
  const pcm = decodeAdpcm(packet);
  if (!pcm) return packet;
  const at = pcm.findIndex((v) => Math.abs(v) >= AUDIBLE);
  if (at < 0) return null;
  const from = Math.max(0, at - SPEAK_RATE / 100);
  return from ? new AdpcmEncoder().encode(pcm.slice(from)) : packet;
}

export const joinPackets = (packets: readonly Uint8Array[]): Buffer => {
  const parts: Uint8Array[] = [];
  for (const p of packets) {
    const n = Buffer.alloc(2);
    n.writeUInt16LE(p.length);
    parts.push(n, p);
  }
  return Buffer.concat(parts);
};

export function splitPackets(b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at + 2 <= b.length; ) {
    const n = b[at]! | (b[at + 1]! << 8);
    out.push(b.subarray(at + 2, at + 2 + n));
    at += 2 + n;
  }
  return out;
}

const bytes = (packets: readonly Uint8Array[]): number => packets.reduce((n, p) => n + p.length, 0);

/** Something to be said, and by whom. Aria when nothing is said. */
export interface Line {
  text: string;
  by?: Panelist;
}

export class Clips {
  /** The longest unused first, so the front is what to drop. */
  private readonly memory = new Map<string, Uint8Array[]>();
  private held = 0;
  private readonly making = new Map<string, Promise<void>>();
  constructor(private readonly db: Db, private readonly speech: Speech, private readonly log: FastifyBaseLogger, private readonly most = MEMORY_BYTES) {}

  private hash(text: string, by?: Panelist): string {
    return createHash('sha256').update(`${this.speech.voiceId(by)}\n${text}`).digest('hex');
  }

  private remember(hash: string, packets: Uint8Array[]): void {
    // A class starting together loads the same one several times over.
    this.forget(hash);
    this.memory.set(hash, packets);
    this.held += bytes(packets);
    for (const k of this.memory.keys()) {
      if (this.held <= this.most || k === hash) break;
      this.forget(k);
    }
  }
  private forget(hash: string): void {
    this.held -= bytes(this.memory.get(hash) ?? []);
    this.memory.delete(hash);
  }
  private recall(hash: string): Uint8Array[] | null {
    const near = this.memory.get(hash);
    if (!near) return null;
    this.memory.delete(hash);
    this.memory.set(hash, near);
    return near;
  }

  private async stored(hash: string): Promise<Uint8Array[] | null> {
    const near = this.recall(hash);
    if (near) return near;
    const row = await this.db.one<{ audio: Uint8Array; old: boolean }>(sql`select audio, used_at < now() - interval '7 days' as old from voice_clips where hash = ${hash}`);
    if (!row) return null;
    if (row.old) await this.db.run(sql`update voice_clips set used_at = now() where hash = ${hash}`);
    const packets = splitPackets(row.audio);
    this.remember(hash, packets);
    return packets;
  }

  /** The recording if it can be played this instant. */
  inMemory(text: string, by?: Panelist): Uint8Array[] | null {
    return this.recall(this.hash(text.trim(), by));
  }

  /** The recording, or the first performance of it while it is being recorded. */
  async *play(text: string, o: { payer?: Payer | null; signal?: AbortSignal; by?: Panelist; /** Not to be stored: something personal is in it. */ passing?: boolean } = {}): AsyncGenerator<Uint8Array, void> {
    const t = text.trim();
    if (!t) return;
    const hash = this.hash(t, o.by);
    // Without the database there is still the voice itself.
    const have = await this.stored(hash).catch((err: Error) => this.log.warn({ err }, 'recordings out of reach'));
    if (have) {
      yield* have;
      return;
    }
    const packets: Uint8Array[] = [];
    const packer = new Packer();
    for await (const pcm of this.speech.say(t, o)) {
      for (const p of packer.push(pcm)) {
        packets.push(p);
        yield p;
      }
    }
    for (const p of packer.end()) {
      packets.push(p);
      yield p;
    }
    // Cut short, silent, or said by somebody else because this voice was refused: not a recording worth keeping.
    if (packets.length && !o.passing && !o.signal?.aborted && hash === this.hash(t, o.by)) await this.store(hash, t, packets, this.speech.voiceId(o.by)).catch((err: Error) => this.log.warn({ err }, 'clip not stored'));
  }

  private async store(hash: string, text: string, packets: Uint8Array[], voice: string): Promise<void> {
    this.remember(hash, packets);
    const ms = Math.round((packets.reduce((n, p) => n + adpcmSamples(p), 0) / SPEAK_RATE) * 1000);
    await this.db.run(sql`insert into voice_clips (hash, text, voice, mime, audio, ms) values (${hash}, ${text}, ${voice}, 'audio/x-adpcm', ${joinPackets(packets)}, ${ms})
      on conflict (hash) do nothing`);
  }

  /** The whole recording, for a plain download. */
  async whole(text: string, payer?: Payer | null, passing = false): Promise<Buffer> {
    const packets: Uint8Array[] = [];
    for await (const p of this.play(text, { payer, passing })) packets.push(p);
    return joinPackets(packets);
  }

  /** Records whatever is missing, a few at a time. Several callers asking for the same one cause one recording. */
  async prepare(lines: ReadonlyArray<string | Line>): Promise<void> {
    const todo = lines.map((l) => (typeof l === 'string' ? { text: l.trim() } : { ...l, text: l.text.trim() })).filter((l) => l.text);
    const work = async () => {
      for (let l = todo.shift(); l; l = todo.shift()) await this.make(l);
    };
    await Promise.all([work(), work(), work()]);
  }

  private make({ text, by }: Line): Promise<void> {
    const hash = this.hash(text, by);
    let job = this.making.get(hash);
    if (!job) {
      job = (async () => {
        if (await this.stored(hash)) return;
        for await (const p of this.play(text, { by })) void p;
      })().finally(() => this.making.delete(hash));
      this.making.set(hash, job);
    }
    return job;
  }
}
