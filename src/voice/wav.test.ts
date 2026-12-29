import { describe, expect, it } from 'vitest';
import { AdpcmEncoder } from '../../shared/adpcm';
import { joinPackets } from '../../server/voice/clips';
import { toWav } from './wav';

describe('a kept recording as a file', () => {
  it('has a proper head, the right length, and the sound itself', async () => {
    const e = new AdpcmEncoder();
    const sound = Int16Array.from({ length: 16_000 }, (_, i) => Math.round(8_000 * Math.sin(i / 8)));
    const packets = [e.encode(sound.slice(0, 9_000)), e.encode(sound.slice(9_000))];
    const blob = toWav(joinPackets(packets));
    const v = new DataView(await blob.arrayBuffer());
    expect(blob.type).toBe('audio/wav');
    expect([v.byteLength, v.getUint32(40, true), v.getUint32(24, true)]).toEqual([44 + 32_000, 32_000, 16_000]);
    expect(String.fromCharCode(...new Uint8Array(v.buffer, 0, 4), ...new Uint8Array(v.buffer, 8, 4))).toBe('RIFFWAVE');
    let off = 0;
    for (let i = 500; i < 16_000; i++) off = Math.max(off, Math.abs(v.getInt16(44 + i * 2, true) - sound[i]!));
    expect(off).toBeLessThan(1_500);
  });
});
