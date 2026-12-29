import { request } from '../api/client';
import type { Sound } from './sound';

/** Plays a practice question in the interviewer's voice: packets, each after its length. Resolves when it has been said. */
export async function speakQuestion(sound: Sound, questionId: string, signal: AbortSignal): Promise<void> {
  const r = await request('GET', `/practice/questions/${encodeURIComponent(questionId)}/audio`, undefined, signal);
  const all = new Uint8Array(await r.arrayBuffer());
  if (signal.aborted) return;
  const id = Math.floor(Math.random() * 1e6) + 1;
  await new Promise<void>((resolve) => {
    const stop = () => {
      sound.drop(id);
      resolve();
    };
    signal.addEventListener('abort', stop, { once: true });
    sound.on = {
      first: () => undefined,
      played: (n) => {
        if (n !== id) return;
        signal.removeEventListener('abort', stop);
        resolve();
      },
    };
    sound.begin(id, false);
    for (let at = 0; at + 2 <= all.length; ) {
      const size = all[at]! | (all[at + 1]! << 8);
      const message = new Uint8Array(size + 1);
      message[0] = id & 255;
      message.set(all.subarray(at + 2, at + 2 + size), 1);
      sound.play(message);
      at += 2 + size;
    }
    sound.end(id);
  });
}
