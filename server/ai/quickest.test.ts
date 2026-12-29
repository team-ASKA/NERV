import { describe, expect, it } from 'vitest';
import { Breaker } from './breaker.js';
import { quickest } from './quickest.js';

/** Answers after `ms`, or never, and remembers whether it was told to stop. */
function person(ms: number | null, fails = false) {
  const p = {
    asked: 0,
    stopped: false,
    ask: (signal: AbortSignal) => {
      p.asked = performance.now();
      return new Promise<object>((resolve, reject) => {
        signal.addEventListener('abort', () => {
          p.stopped = true;
          reject(new Error('stopped'));
        });
        if (ms !== null) setTimeout(() => (fails ? reject(new Error('failed')) : resolve(p)), ms);
      });
    },
  };
  return p;
}
const race = (people: Array<ReturnType<typeof person>>, limitMs = 1_000, signal?: AbortSignal) => quickest(people.map((p) => p.ask), { waitMs: 60, limitMs, signal });

describe('the quickest answer', () => {
  it('asks nobody else when the first answers in time', async () => {
    const [a, b] = [person(10), person(10)];
    expect(await race([a, b])).toBe(a);
    expect([a.stopped, b.asked]).toEqual([false, 0]);
  });

  it('asks the next at once after a failure', async () => {
    const [a, b] = [person(5, true), person(5)];
    expect(await race([a, b])).toBe(b);
    expect(b.asked - a.asked).toBeLessThan(50);
  });

  it('asks the next as well when the first keeps quiet, and stops whoever loses', async () => {
    const [a, b, c] = [person(null), person(20), person(20)];
    expect(await race([a, b, c])).toBe(b);
    expect(b.asked - a.asked).toBeGreaterThan(50);
    expect([a.stopped, b.stopped, c.asked]).toEqual([true, false, 0]);
  });

  it('still hears the first when it is only slow', async () => {
    const [a, b] = [person(90), person(null)];
    expect(await race([a, b])).toBe(a);
    expect(b.stopped).toBe(true);
  });

  it('gives up when everybody fails, when time runs out, and when nobody wants to know any more', async () => {
    await expect(race([person(5, true), person(5, true)])).rejects.toThrow('failed');
    const [a, b] = [person(null), person(null)];
    await expect(race([a, b], 100)).rejects.toThrow('in time');
    expect([a.stopped, b.stopped]).toEqual([true, true]);
    const stop = new AbortController();
    const c = person(null);
    setTimeout(() => stop.abort(new Error('they went on')), 10);
    await expect(race([c], 1_000, stop.signal)).rejects.toThrow('they went on');
    expect(c.stopped).toBe(true);
    await expect(race([])).rejects.toThrow();
  });

  it('can stop the winner later', async () => {
    const stop = new AbortController();
    const a = person(5);
    await race([a], 1_000, stop.signal);
    expect(a.stopped).toBe(false);
    stop.abort();
    expect(a.stopped).toBe(true);
  });
});

describe('leaving a service alone', () => {
  it('rests after several failures in a row, and tries again later', () => {
    let now = 0;
    const b = new Breaker({ after: 2, restMs: 1_000 }, () => now);
    expect(b.missed()).toBe(false);
    b.worked();
    expect(b.missed()).toBe(false);
    expect(b.missed()).toBe(true);
    expect(b.resting).toBe(true);
    // Those already on their way fail too: that is not news.
    expect([b.missed(), b.missed()]).toEqual([false, false]);
    now = 1_001;
    expect(b.resting).toBe(false);
    b.rest(5_000);
    expect(b.resting).toBe(true);
    b.wake();
    expect(b.resting).toBe(false);
  });
});
