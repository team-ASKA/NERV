/**
 * IMA ADPCM: speech at four bits a sample. A quarter of the data of plain
 * audio with no delay, so an interview works on a weak mobile connection.
 *
 * Every packet starts with the decoder's state, so each can be read on its own
 * and a stream of them joins without clicks.
 *
 *   bytes 0-1  first predictor, signed 16 bit, little endian
 *   byte  2    step index
 *   byte  3    1 when the last half byte is padding
 *   rest       two samples a byte, low half first
 */

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];
const HEADER = 4;

const clampIndex = (i: number) => (i < 0 ? 0 : i > 88 ? 88 : i);
const clampSample = (v: number) => (v < -32768 ? -32768 : v > 32767 ? 32767 : v);

/** The sample a code stands for, given the one before it. */
function step(predictor: number, index: number, code: number): number {
  const s = STEPS[index]!;
  let d = s >> 3;
  if (code & 4) d += s;
  if (code & 2) d += s >> 1;
  if (code & 1) d += s >> 2;
  return clampSample(code & 8 ? predictor - d : predictor + d);
}

export class AdpcmEncoder {
  private predictor = 0;
  private index = 0;

  encode(pcm: Int16Array): Uint8Array {
    const out = new Uint8Array(HEADER + ((pcm.length + 1) >> 1));
    out[0] = this.predictor & 255;
    out[1] = (this.predictor >> 8) & 255;
    out[2] = this.index;
    out[3] = pcm.length & 1;
    let predictor = this.predictor;
    let index = this.index;
    for (let i = 0; i < pcm.length; i++) {
      const s = STEPS[index]!;
      let diff = pcm[i]! - predictor;
      let code = 0;
      if (diff < 0) {
        code = 8;
        diff = -diff;
      }
      if (diff >= s) {
        code |= 4;
        diff -= s;
      }
      if (diff >= s >> 1) {
        code |= 2;
        diff -= s >> 1;
      }
      if (diff >= s >> 2) code |= 1;
      predictor = step(predictor, index, code);
      index = clampIndex(index + MOVE[code & 7]!);
      out[HEADER + (i >> 1)]! |= i & 1 ? code << 4 : code;
    }
    this.predictor = predictor;
    this.index = index;
    return out;
  }
}

/** Null when the packet cannot be one of ours. */
export function decodeAdpcm(packet: Uint8Array): Int16Array | null {
  if (packet.length < HEADER || packet[2]! > 88 || packet[3]! > 1) return null;
  const n = (packet.length - HEADER) * 2 - packet[3]!;
  if (n < 0) return null;
  const out = new Int16Array(n);
  let predictor = ((packet[0]! | (packet[1]! << 8)) << 16) >> 16;
  let index = packet[2]!;
  for (let i = 0; i < n; i++) {
    const b = packet[HEADER + (i >> 1)]!;
    const code = i & 1 ? b >> 4 : b & 15;
    predictor = step(predictor, index, code);
    index = clampIndex(index + MOVE[code & 7]!);
    out[i] = predictor;
  }
  return out;
}

export const adpcmSamples = (packet: Uint8Array): number => Math.max(0, (packet.length - HEADER) * 2 - (packet[3] ?? 0));
