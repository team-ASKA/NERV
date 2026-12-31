import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BrowserDictation,
  BrowserDrillEar,
  browserSpeechAvailable,
  resetBrowserSpeechAvailability,
  type SpeechErrorEventLike,
  type SpeechRecognitionLike,
  type SpeechResultEventLike,
} from './browserSpeech';

class FakeRecognition implements SpeechRecognitionLike {
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onresult: ((e: SpeechResultEventLike) => void) | null = null;
  onspeechend: (() => void) | null = null;
  onerror: ((e: SpeechErrorEventLike) => void) | null = null;
  onend: (() => void) | null = null;
  started = 0;
  stopped = 0;
  aborted = 0;

  start(): void {
    this.started += 1;
    this.onstart?.();
  }
  stop(): void {
    this.stopped += 1;
    this.onend?.();
  }
  abort(): void {
    this.aborted += 1;
  }

  emitResult(items: Array<{ transcript: string; isFinal: boolean }>, resultIndex = 0): void {
    const results: Record<number, { isFinal: boolean; length: number; 0: { transcript: string } }> & { length: number } = { length: items.length };
    items.forEach((it, i) => {
      results[i] = { isFinal: it.isFinal, length: 1, 0: { transcript: it.transcript } };
    });
    this.onresult?.({ resultIndex, results });
  }
  emitError(error: string): void {
    this.onerror?.({ error });
  }
}

afterEach(() => {
  resetBrowserSpeechAvailability();
  vi.useRealTimers();
});

describe('BrowserDictation', () => {
  it('streams interim and final words, normalises marine terms, and flushes pending interim on end()', async () => {
    const rec = new FakeRecognition();
    let ready = 0;
    const words: Array<[string, boolean]> = [];
    const d = new BrowserDictation(
      {
        ready: () => {
          ready += 1;
        },
        words: (text, done) => words.push([text, done]),
        denied: () => {
          throw new Error('unexpected denied');
        },
        fallback: () => {
          throw new Error('unexpected fallback');
        },
      },
      () => rec,
    );

    expect(d.start()).toBe(true);
    expect(ready).toBe(1);
    expect(rec.lang).toBe('en-IN');
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);

    rec.emitResult([{ transcript: 'solas is about', isFinal: false }]);
    rec.emitResult([{ transcript: 'solas is about safety.', isFinal: true }]);
    rec.emitResult([{ transcript: 'marpol covers pollution', isFinal: false }]);
    await d.end();

    expect(words).toEqual([
      ['SOLAS is about', false],
      ['SOLAS is about safety.', true],
      ['MARPOL covers pollution', false],
      ['MARPOL covers pollution', true],
    ]);
  });

  it('restarts automatically after mobile silence auto-end until end() is called', async () => {
    vi.useFakeTimers();
    const created: FakeRecognition[] = [];
    const d = new BrowserDictation(
      {
        ready: () => undefined,
        words: () => undefined,
        denied: () => undefined,
        fallback: () => undefined,
      },
      () => {
        const rec = new FakeRecognition();
        created.push(rec);
        return rec;
      },
    );

    d.start();
    expect(created).toHaveLength(1);
    created[0]!.onend?.();
    await vi.advanceTimersByTimeAsync(100);
    expect(created).toHaveLength(2);
    d.close();
  });

  it('triggers automatic fallback and disables browser speech on service errors', () => {
    const rec = new FakeRecognition();
    const fallbacks: string[] = [];
    const d = new BrowserDictation(
      {
        ready: () => undefined,
        words: () => undefined,
        denied: () => undefined,
        fallback: (reason) => fallbacks.push(reason),
      },
      () => rec,
    );

    d.start();
    rec.emitError('network');
    expect(fallbacks).toEqual(['network']);
    expect(browserSpeechAvailable()).toBe(false);
  });

  it('reports permission denial without falling back', () => {
    const rec = new FakeRecognition();
    const denied: string[] = [];
    const fallbacks: string[] = [];
    const d = new BrowserDictation(
      {
        ready: () => undefined,
        words: () => undefined,
        denied: (m) => denied.push(m),
        fallback: (r) => fallbacks.push(r),
      },
      () => rec,
    );

    d.start();
    rec.emitError('not-allowed');
    expect(denied).toHaveLength(1);
    expect(fallbacks).toEqual([]);
  });
});

describe('BrowserDrillEar', () => {
  it('starts a stretch on speech, sends interim/final words, stops after pause, and pauses while interviewer speaks', async () => {
    vi.useFakeTimers();
    const created: FakeRecognition[] = [];
    const events: string[] = [];
    const ear = new BrowserDrillEar(
      {
        start: () => events.push('start'),
        heard: (text, final) => events.push(`${final ? 'final' : 'interim'}:${text}`),
        stop: () => events.push('stop'),
        fallback: (r) => events.push(`fallback:${r}`),
      },
      () => {
        const rec = new FakeRecognition();
        created.push(rec);
        return rec;
      },
      120,
    );

    ear.setActive(true);
    expect(created).toHaveLength(1);
    created[0]!.emitResult([{ transcript: 'stcw governs', isFinal: false }]);
    created[0]!.emitResult([{ transcript: 'stcw governs training.', isFinal: true }]);
    await vi.advanceTimersByTimeAsync(150);

    expect(events).toEqual([
      'start',
      'interim:STCW governs',
      'final:STCW governs training.',
      'stop',
    ]);

    // Pausing while the interviewer speaks aborts recognition cleanly.
    ear.setActive(false);
    expect(created[0]!.aborted).toBe(1);
    ear.close();
  });

  it('falls back to server transcription on service error', () => {
    const rec = new FakeRecognition();
    const fallbacks: string[] = [];
    const ear = new BrowserDrillEar(
      {
        start: () => undefined,
        heard: () => undefined,
        stop: () => undefined,
        fallback: (r) => fallbacks.push(r),
      },
      () => rec,
    );

    ear.setActive(true);
    rec.emitError('service-not-allowed');
    expect(fallbacks).toEqual(['service-not-allowed']);
  });
});
