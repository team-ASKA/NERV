import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Keeper, clock, keptAnswers, type Saving } from './keeper';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(send: (rev: number, a: string) => Promise<{ over: boolean }>) {
  const kept = new Map<string, string>();
  const said: Saving[] = [];
  const k = new Keeper({ rev: 3, key: 'k', send, on: (s) => said.push(s), isElsewhere: (e) => (e as Error).message === 'elsewhere', store: { setItem: (a, b) => void kept.set(a, b), removeItem: (a) => void kept.delete(a) } });
  return { k, kept, said };
}
const ok = { over: false };

describe('saving a test', () => {
  it('waits for a pause, then sends the newest answers once', async () => {
    const sent: Array<[number, string]> = [];
    const { k, kept, said } = setup(async (rev, a) => (sent.push([rev, a]), ok));
    k.change([1, null]);
    k.change([1, 2]);
    expect(kept.get('k')).toBe('12');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent).toEqual([[4, '12']]);
    expect(said.pop()).toBe('saved');
    expect(kept.size).toBe(0);
  });

  it('tries again with a new number when the connection is lost, and keeps the answers here until then', async () => {
    let down = true;
    const sent: Array<[number, string]> = [];
    const { k, kept, said } = setup(async (rev, a) => {
      sent.push([rev, a]);
      if (down) throw new Error('offline');
      return ok;
    });
    k.change([0, null]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(said.pop()).toBe('waiting');
    k.change([0, 3]);
    down = false;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sent).toEqual([[4, '0-'], [5, '03']]);
    expect(kept.size).toBe(0);
  });

  it('sends what changed while a save was on its way', async () => {
    const sent: string[] = [];
    let let1: () => void = () => undefined;
    const { k } = setup((_rev, a) => (sent.push(a), sent.length === 1 ? new Promise((r) => (let1 = () => r(ok))) : Promise.resolve(ok)));
    k.change([0, null]);
    await vi.advanceTimersByTimeAsync(1_000);
    k.change([0, 1]);
    const all = k.flush();
    let1();
    await all;
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toEqual(['0-', '01']);
  });

  it('stops when the test is open elsewhere, and when it is over', async () => {
    const a = setup(() => Promise.reject(new Error('elsewhere')));
    a.k.change([0]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(a.said).toEqual(['saving', 'elsewhere']);
    const b = setup(async () => ({ over: true }));
    b.k.change([0]);
    await vi.advanceTimersByTimeAsync(60_000);
    b.k.change([1]);
    expect(b.said).toEqual(['saving', 'over']);
  });
});

it('takes back only answers that fit', () => {
  const store = (v: string | null) => ({ getItem: () => v });
  expect(keptAnswers(store('0-3'), 'k', 3)).toEqual([0, null, 3]);
  expect(keptAnswers(store('0-3'), 'k', 4)).toBeNull();
  expect(keptAnswers(store('abc'), 'k', 3)).toBeNull();
  expect(keptAnswers(undefined, 'k', 3)).toBeNull();
});

it('writes a clock', () => {
  expect([clock(10_800), clock(3_599), clock(65.2), clock(0), clock(-4)]).toEqual(['3:00:00', '59:59', '1:06', '0:00', '0:00']);
});
