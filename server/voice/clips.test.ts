import { describe, expect, it } from 'vitest';
import { AdpcmEncoder, adpcmSamples, decodeAdpcm } from '../../shared/adpcm.js';
import { pino } from 'pino';
import type { Db } from '../db/index.js';
import { Clips, withoutLead } from './clips.js';
import { SPEAK_RATE, type Speech } from './speech.js';

const packet = (quietMs: number, loudMs: number) => {
  const quiet = (quietMs * SPEAK_RATE) / 1000;
  const pcm = Int16Array.from({ length: quiet + (loudMs * SPEAK_RATE) / 1000 }, (_, i) => (i < quiet ? (i % 5) - 2 : Math.round(6_000 * Math.sin(i / 9))));
  return new AdpcmEncoder().encode(pcm);
};

describe('the first sound of a reply', () => {
  it('loses the silence before it, and nothing of the speech', () => {
    const cut = withoutLead(packet(60, 40))!;
    expect(adpcmSamples(cut) / (SPEAK_RATE / 1000)).toBeGreaterThanOrEqual(45);
    expect(adpcmSamples(cut) / (SPEAK_RATE / 1000)).toBeLessThan(55);
    expect(Math.max(...decodeAdpcm(cut)!)).toBeGreaterThan(5_000);
  });
  it('is dropped while there is nothing to hear, and left alone when it starts at once', () => {
    expect(withoutLead(packet(100, 0))).toBeNull();
    const loud = packet(0, 100);
    expect(withoutLead(loud)).toBe(loud);
  });
});

describe('recordings in memory', () => {
  /** Each recording in the database is one packet of 100 bytes. */
  const row = { audio: Buffer.concat([Buffer.from([100, 0]), Buffer.alloc(100, 7)]), old: false };
  const db = { one: async () => row, run: async () => 0 } as unknown as Db;
  const make = (most: number) => new Clips(db, { voiceId: () => 'one' } as Speech, pino({ level: 'silent' }), most);
  const play = async (c: Clips, text: string) => {
    for await (const p of c.play(text)) void p;
  };

  it('counts one that a whole class loads at once only once', async () => {
    const c = make(300);
    await Promise.all(Array.from({ length: 40 }, () => play(c, 'Why does a ship float?')));
    await play(c, 'What is ballast?');
    expect(c.inMemory('Why does a ship float?')).not.toBeNull();
    expect(c.inMemory('What is ballast?')).not.toBeNull();
  });
  it('drops the one that was not used for longest', async () => {
    const c = make(200);
    await play(c, 'first');
    await play(c, 'second');
    expect(c.inMemory('first')).not.toBeNull();
    await play(c, 'third');
    expect(c.inMemory('second')).toBeNull();
    expect(c.inMemory('first')).not.toBeNull();
    expect(c.inMemory('third')).not.toBeNull();
  });
});
