import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
let { hush, readAloud, unlockVoice } = await import('./ownVoice');

interface Said {
  text: string;
  volume: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}
let said: Said[] = [];
let cancelled = 0;
const synth = {
  speaking: false,
  pending: false,
  getVoices: () => [{ lang: 'fr-FR' }, { lang: 'en-GB' }, { lang: 'en-IN' }],
  speak: (u: Said) => void said.push(u),
  cancel: () => void (cancelled += 1),
};
const TEXT = 'What is the first thing you do when you hear the fire alarm?';
const read = (text = TEXT) => {
  const seen = { started: 0, done: 0 };
  readAloud(text, () => (seen.started += 1), () => (seen.done += 1));
  return seen;
};

beforeEach(async () => {
  vi.resetModules();
  ({ hush, readAloud, unlockVoice } = await import('./ownVoice'));
  vi.useFakeTimers();
  said = [];
  cancelled = 0;
  Object.assign(synth, { speaking: false, pending: false });
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    volume = 1;
    onstart = null;
    onend = null;
    onerror = null;
    constructor(readonly text: string) {}
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('words without a recording', () => {
  it('are read out, and the interview goes on when they have been said', () => {
    const seen = read();
    expect(said[0]).toMatchObject({ text: TEXT, lang: 'en-IN', voice: { lang: 'en-IN' } });
    said[0]!.onstart!();
    expect(seen).toEqual({ started: 1, done: 0 });
    vi.advanceTimersByTime(5_000);
    expect(seen).toEqual({ started: 1, done: 0 });
    said[0]!.onend!();
    vi.advanceTimersByTime(60_000);
    expect(seen).toEqual({ started: 1, done: 1 });
  });

  it('do not hold the interview up when the browser never says that it has finished', () => {
    const seen = read();
    said[0]!.onstart!();
    vi.advanceTimersByTime(3_000 + TEXT.length * 110);
    expect(seen.done).toBe(1);
  });

  it('are shown with time to read them when a phone stays silent and says nothing about it', () => {
    const seen = read();
    vi.advanceTimersByTime(2_400);
    expect(seen).toEqual({ started: 0, done: 0 });
    vi.advanceTimersByTime(100);
    expect(seen).toEqual({ started: 1, done: 0 });
    vi.advanceTimersByTime(TEXT.length * 45);
    expect(seen).toEqual({ started: 1, done: 1 });
  });

  it('do not wait as long again on a phone that stayed silent, until it speaks after all', () => {
    read();
    vi.advanceTimersByTime(2_500);
    const second = read();
    vi.advanceTimersByTime(300);
    expect(second).toEqual({ started: 1, done: 0 });
    said[1]!.onstart!();
    said[1]!.onend!();
    const third = read();
    vi.advanceTimersByTime(300);
    expect(third).toEqual({ started: 0, done: 0 });
  });

  it('are heard to the end when the voice only took long to begin', () => {
    const seen = read();
    vi.advanceTimersByTime(3_000);
    said[0]!.onstart!();
    vi.advanceTimersByTime(TEXT.length * 45 + 100);
    expect(seen.done).toBe(0);
    said[0]!.onend!();
    expect(seen.done).toBe(1);
  });

  it('are not spoken into the answer when the voice begins after its time', () => {
    const seen = read();
    vi.advanceTimersByTime(2_500 + TEXT.length * 45);
    expect(seen.done).toBe(1);
    said[0]!.onstart!();
    expect(cancelled).toBe(1);
    expect(seen).toEqual({ started: 1, done: 1 });
  });

  it('are shown at once when the browser refuses, but not when they were called off', () => {
    const refused = read();
    said[0]!.onerror!({ error: 'not-allowed' });
    expect(refused).toEqual({ started: 1, done: 0 });
    vi.advanceTimersByTime(TEXT.length * 45);
    expect(refused).toEqual({ started: 1, done: 1 });

    const calledOff = read();
    said[1]!.onerror!({ error: 'canceled' });
    expect(calledOff).toEqual({ started: 0, done: 1 });
    vi.advanceTimersByTime(60_000);
    expect(calledOff).toEqual({ started: 0, done: 1 });
  });

  it('are not kept waiting behind something that is stuck', () => {
    read();
    expect(cancelled).toBe(0);
    synth.pending = true;
    read();
    expect(cancelled).toBe(1);
    expect(said).toHaveLength(2);
  });

  it('are left on the screen in a browser that has no voice', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const seen = read();
    expect(seen).toEqual({ started: 1, done: 0 });
    vi.advanceTimersByTime(TEXT.length * 45);
    expect(seen).toEqual({ started: 1, done: 1 });
    expect(() => {
      hush();
      unlockVoice();
    }).not.toThrow();
    const nothing = read('');
    vi.advanceTimersByTime(1);
    expect(nothing).toEqual({ started: 1, done: 1 });
  });
});

it('asks the voice for nothing at all during the first tap, so that a phone lets it speak later', () => {
  unlockVoice();
  expect(said).toHaveLength(1);
  expect(said[0]).toMatchObject({ text: ' ', volume: 0 });
});
