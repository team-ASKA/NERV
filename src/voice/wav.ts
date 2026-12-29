/** A kept recording as a file that any player understands. */

import { decodeAdpcm } from '../../shared/adpcm';

const RATE = 16_000;

/** Stored as packets, each after its length in two bytes. */
export function toWav(stored: Uint8Array): Blob {
  const parts: Int16Array[] = [];
  for (let at = 0; at + 2 <= stored.length; ) {
    const size = stored[at]! | (stored[at + 1]! << 8);
    const pcm = decodeAdpcm(stored.subarray(at + 2, at + 2 + size));
    if (pcm) parts.push(pcm);
    at += 2 + size;
  }
  const bytes = parts.reduce((n, p) => n + p.length, 0) * 2;
  const head = new DataView(new ArrayBuffer(44));
  const word = (at: number, text: string) => [...text].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  head.setUint32(4, 36 + bytes, true);
  word(8, 'WAVEfmt ');
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, RATE, true);
  head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  word(36, 'data');
  head.setUint32(40, bytes, true);
  return new Blob([head.buffer, ...(parts as unknown as BlobPart[])], { type: 'audio/wav' });
}
