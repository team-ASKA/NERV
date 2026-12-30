/** Speech and transcription when Amazon is quick, slow, full, refuses or is gone. Amazon here is a stand-in that behaves as it was seen to on 30 December 2026. */

import { Readable } from 'node:stream';
import type { FastifyBaseLogger } from 'fastify';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Gate } from '../ai/gate.js';
import type { AiConfig } from '../config.js';
import type { Usage } from '../lib/usage.js';
import type { Panelist } from '../../shared/panel.js';
import type { Manner } from '../../shared/mood.js';
import { AmazonSpeech, HEAR_RATE, PATIENCE } from './speech.js';

type Mood = 'good' | 'hangs' | 'halfway' | 'refused' | 'full' | 'broken';
const world = vi.hoisted(() => ({
  voice: 'good' as Mood,
  /** One for each stream, then the last one again. */
  ears: ['good'] as Mood[],
  /** Polly will not do these. */
  silent: [] as string[],
  slow: [] as string[],
  stiff: false,
  said: [] as Array<{ words: string; voice: string }>,
  /** Bytes that each stream was sent. */
  heard: [] as number[],
  stopped: 0,
}));

vi.mock('../ai/aws.js', async (original) => {
  const fail = (name: string) => Object.assign(new Error(name), { name });
  const aborted = (signal: AbortSignal) => new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason as Error), { once: true }));
  return {
    ...(await original<typeof import('../ai/aws.js')>()),
    awsIn: () => ({
      warm: async () => undefined,
      async say(words: string, voice: { name: string }, signal: AbortSignal) {
        world.said.push({ words, voice: voice.name });
        await new Promise((r) => setTimeout(r, 5));
        signal.throwIfAborted();
        if (world.voice === 'hangs' || world.slow.includes(voice.name)) await aborted(signal);
        if (world.voice === 'refused') throw fail('AccessDeniedException');
        if (world.voice === 'full') throw fail('ThrottlingException');
        if (world.voice === 'broken' || world.silent.includes(voice.name) || (world.stiff && words.includes('prosody'))) throw fail('ServiceFailureException');
        return Readable.from((async function* () {
          yield Buffer.alloc(321, 1);
          if (world.voice === 'halfway') throw fail('socket hang up');
          yield Buffer.alloc(319, 1);
        })());
      },
      async *hear(sound: AsyncIterable<Buffer>, signal: AbortSignal) {
        const at = world.heard.push(0) - 1;
        const how = world.ears[Math.min(at, world.ears.length - 1)]!;
        if (how === 'refused') throw fail('UnrecognizedClientException');
        if (how === 'full') throw fail('LimitExceededException');
        for await (const b of sound) {
          world.heard[at]! += b.length;
          if (how === 'broken') throw fail('InternalFailureException');
          yield { text: 'solas is', final: false };
        }
        if (signal.aborted) world.stopped += 1;
        signal.throwIfAborted();
        if (how === 'hangs') await aborted(signal);
        yield { text: 'Solas is about safety.', final: true };
        yield { text: 'Marpole is', final: false };
        yield { text: 'Marpole is about pollution.', final: true };
      },
    }),
  };
});

const usual = { ...PATIENCE };
beforeEach(() => {
  Object.assign(world, { voice: 'good', ears: ['good'], silent: [], slow: [], stiff: false, said: [], heard: [], stopped: 0 });
  Object.assign(PATIENCE, { firstSound: 60, nextSound: 60, lastWords: 60, again: 60, account: 150, service: 150, manner: 120, person: 200 });
});
afterAll(() => Object.assign(PATIENCE, usual));

function open(o: { over?: Partial<AiConfig>; rpm?: Partial<AiConfig['rpm']>; spent?: boolean } = {}) {
  const told: string[] = [];
  const used: Array<[string, number]> = [];
  const log = { warn: () => undefined } as unknown as FastifyBaseLogger;
  const voices = { hr: { name: 'Kajal', engine: 'neural' }, captain: { name: 'Arjun', engine: 'generative' }, chief: { name: 'Kiara', engine: 'generative' } };
  const usage = { add: (_: unknown, what: string, n: number) => used.push([what, n]), over: () => o.spent ?? false } as unknown as Usage;
  const speech = new AmazonSpeech({ awsRegion: 'ap-southeast-2', voices, ...o.over } as AiConfig, new Gate((o.rpm ?? {}) as AiConfig['rpm']), usage, log, (_, m) => told.push(m));
  const say = async (manner?: Manner, by?: Panelist, text = 'Good.') => {
    let bytes = 0;
    for await (const b of speech.say(text, { manner, by })) bytes += b.length;
    return bytes;
  };
  const partials: string[] = [];
  const hear = async (seconds = 1) => {
    const h = speech.hear({ onPartial: (t) => partials.push(t) });
    h.push(Buffer.alloc(Math.round(HEAR_RATE * seconds) * 2));
    return h.end();
  };
  return { speech, say, hear, told, used, partials };
}
const calm = { pace: 0.9, life: 0.5 };
/** 320 samples at 16 kHz become 480 at 24, and a few more from the filter. */
const WHOLE = 996;

describe('speaking', () => {
  it('has a voice for each on the panel, and counts the letters once', async () => {
    const a = open();
    expect([await a.say(), await a.say(undefined, 'captain')]).toEqual([WHOLE, WHOLE]);
    expect(world.said.map((s) => s.voice)).toEqual(['Kajal', 'Arjun']);
    expect(a.used).toEqual([['tts_chars', 5], ['tts_chars', 5]]);
    expect(a.speech.voiceId('captain')).toBe('polly/Arjun:generative/24000');
    expect(a.told).toEqual([]);
  });

  it('speaks more slowly for one student, and never takes words for markup', async () => {
    const a = open();
    await a.say(calm);
    await a.say(undefined, 'hr', 'Is 3 < 5 & 5 > 3?');
    expect(world.said.map((s) => s.words)).toEqual(['<speak><prosody rate="90%">Good.</prosody></speak>', '<speak>Is 3 &lt; 5 &amp; 5 &gt; 3?</speak>']);
  });

  it('says the same words plainly when the voice will not change its manner, and tries again later', async () => {
    const a = open();
    world.stiff = true;
    expect([await a.say(calm), await a.say(calm)]).toEqual([WHOLE, WHOLE]);
    expect(world.said.filter((s) => s.words.includes('prosody'))).toHaveLength(1);
    expect(a.told).toEqual([]);
    world.stiff = false;
    await new Promise((r) => setTimeout(r, 160));
    await a.say(calm);
    expect(world.said.at(-1)!.words).toContain('prosody');
  });

  it('lends the voice of Aria to somebody whose own does not work', async () => {
    const a = open();
    world.silent = ['Arjun'];
    expect([await a.say(undefined, 'captain'), await a.say(undefined, 'captain')]).toEqual([WHOLE, WHOLE]);
    expect(world.said.map((s) => s.voice)).toEqual(['Arjun', 'Kajal', 'Kajal']);
    expect(a.told).toEqual([expect.stringMatching(/"Arjun:generative".*POLLY_VOICE_CAPTAIN/)]);
    // Recordings made meanwhile are not taken for those of the captain.
    expect(a.speech.voiceId('captain')).toBe(a.speech.voiceId('hr'));
  });

  it('forgives a voice that was slow once, and not twice in a row', async () => {
    const a = open();
    world.slow = ['Arjun'];
    expect(await a.say(undefined, 'captain')).toBe(WHOLE);
    expect(a.speech.voiceId('captain')).not.toBe(a.speech.voiceId('hr'));
    world.slow = [];
    await a.say(undefined, 'captain');
    world.slow = ['Arjun'];
    await a.say(undefined, 'captain');
    expect(a.told).toEqual([]);
    await a.say(undefined, 'captain');
    expect(a.speech.voiceId('captain')).toBe(a.speech.voiceId('hr'));
    expect(a.told).toHaveLength(1);
  });

  it('counts a remark that was cut off, and makes nothing for somebody who has gone', async () => {
    const a = open();
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 2);
    for await (const _ of a.speech.say('Good.', { signal: stop.signal })) void _;
    expect(a.used).toEqual([['tts_chars', 5]]);
    for await (const _ of a.speech.say('Good.', { signal: stop.signal })) void _;
    expect(world.said).toHaveLength(1);
    expect(a.told).toEqual([]);
  });

  it('asks a closed account once, tells the administrator, and asks again later or when told to', async () => {
    const a = open();
    world.voice = 'refused';
    await expect(a.say()).rejects.toThrow('AWS refused this server');
    await expect(a.say()).rejects.toThrow('AWS refused this server');
    expect(world.said).toHaveLength(1);
    expect(a.told).toEqual([expect.stringMatching(/Until then the browser reads out/)]);
    expect(a.used).toEqual([]);
    world.voice = 'good';
    a.speech.askAgain();
    expect(await a.say()).toBe(WHOLE);
    world.voice = 'refused';
    await expect(a.say()).rejects.toThrow();
    world.voice = 'good';
    await new Promise((r) => setTimeout(r, 170));
    expect(await a.say()).toBe(WHOLE);
  });

  it('is left alone after it hung twice in a row, and listening goes on', async () => {
    const a = open();
    world.voice = 'hangs';
    const began = performance.now();
    await expect(a.say()).rejects.toThrow('in time');
    await expect(a.say()).rejects.toThrow('in time');
    expect(performance.now() - began).toBeLessThan(500);
    const asked = world.said.length;
    await expect(a.say()).rejects.toThrow('left alone');
    expect(world.said).toHaveLength(asked);
    expect(a.told).toEqual([expect.stringMatching(/speech failed twice in a row/)]);
    expect(await a.hear()).toContain('SOLAS');
  });

  it('never says half a sentence twice', async () => {
    const a = open();
    world.voice = 'halfway';
    let bytes = 0;
    await expect((async () => {
      for await (const b of a.speech.say('Good.')) bytes += b.length;
    })()).rejects.toThrow();
    expect([bytes > 0, world.said.length]).toEqual([true, 1]);
  });

  it('does not take a busy moment for a broken service', async () => {
    const a = open();
    world.voice = 'full';
    for (let i = 0; i < 3; i++) await expect(a.say()).rejects.toThrow();
    world.voice = 'good';
    expect(await a.say()).toBe(WHOLE);
    expect(a.told).toEqual(Array(3).fill(expect.stringMatching(/Service Quotas/)));
  });
});

describe('hearing', () => {
  it('writes along, puts the pieces together and knows the names of the sea', async () => {
    const a = open();
    expect(await a.hear()).toBe('SOLAS is about safety. MARPOL is about pollution.');
    expect(a.partials.slice(0, 2)).toEqual(['SOLAS is', 'SOLAS is']);
    expect(a.partials).toContain('SOLAS is about safety. MARPOL is');
    expect(world.heard).toEqual([HEAR_RATE * 2]);
    expect(a.used).toEqual([['stt_seconds', 1]]);
  });

  it('pays nothing for a click, and only for the sound of a cough', async () => {
    const a = open();
    expect(await a.hear(0.1)).toBe('');
    expect([world.heard, a.used]).toEqual([[], []]);
    const cough = a.speech.hear({});
    cough.push(Buffer.alloc(HEAR_RATE));
    await new Promise((r) => setTimeout(r, 5));
    cough.drop();
    cough.drop();
    cough.push(Buffer.alloc(HEAR_RATE));
    await vi.waitFor(() => expect(world.stopped).toBe(1));
    expect(a.used).toEqual([['stt_seconds', 0.5]]);
  });

  it.each(['broken', 'hangs', 'full'] as const)('sends everything once more when the stream was %s', async (how) => {
    const a = open();
    world.ears = [how, 'good'];
    expect(await a.hear(1.5)).toContain('MARPOL');
    expect(world.heard).toHaveLength(2);
    expect(world.heard[1]).toBe(1.5 * HEAR_RATE * 2);
    expect(a.told).toEqual([]);
  });

  it('says that it could not, and tells the administrator the second time', async () => {
    const a = open();
    world.ears = ['broken'];
    await expect(a.hear()).rejects.toThrow();
    await expect(a.hear()).rejects.toThrow();
    expect(a.told).toEqual([expect.stringMatching(/transcription failed twice in a row/)]);
    // No live try while it rests, but the answer is not given up without one.
    world.heard = [];
    world.ears = ['good'];
    expect(await a.hear()).toContain('SOLAS');
    expect(world.heard).toHaveLength(1);
  });

  it('does not try a closed account twice', async () => {
    const a = open();
    world.ears = ['refused'];
    await expect(a.hear()).rejects.toThrow('AWS refused this server');
    await expect(a.hear()).rejects.toThrow('AWS refused this server');
    expect(world.heard).toHaveLength(1);
    expect(a.told).toHaveLength(1);
  });
});

it('spends nothing more once the day has cost enough', async () => {
  const a = open({ spent: true });
  await expect(a.say()).rejects.toThrow('spending limit');
  await expect(a.hear()).rejects.toThrow('spending limit');
  expect([world.said, world.heard, a.used]).toEqual([[], [], []]);
});
