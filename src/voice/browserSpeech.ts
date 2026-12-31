/**
 * Browser-side speech recognition (Web Speech API) for zero-cost dictation and
 * daily drills, with clean automatic fallback to Amazon Transcribe whenever
 * a browser does not support it or its speech service fails.
 */

import { asWritten } from '../../shared/terms';

export interface SpeechResultItem {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: { readonly transcript: string } | undefined;
}

export interface SpeechResultEventLike {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: SpeechResultItem | undefined };
}

export interface SpeechErrorEventLike {
  readonly error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: SpeechResultEventLike) => void) | null;
  onspeechend: (() => void) | null;
  onerror: ((e: SpeechErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function speechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Remembered for this page load once browser speech fails with a service/hardware error. */
let disabled = false;

export function browserSpeechSupported(): boolean {
  return speechCtor() !== null;
}

export function browserSpeechAvailable(): boolean {
  return !disabled && browserSpeechSupported();
}

export function disableBrowserSpeech(): void {
  disabled = true;
}

export function resetBrowserSpeechAvailability(): void {
  disabled = false;
}

const DENIED_ERRORS = new Set(['not-allowed', 'permission-denied']);
const IGNORABLE_ERRORS = new Set(['no-speech']);

export interface BrowserDictationEvents {
  ready(): void;
  words(text: string, done: boolean): void;
  denied(message: string): void;
  fallback(reason: string): void;
}

/** Continuous browser dictation for Practice and Coach text fields. */
export class BrowserDictation {
  private rec: SpeechRecognitionLike | null = null;
  private started = false;
  private stopping = false;
  private closed = false;
  private lastInterim = '';
  private doneResolve: (() => void) | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly on: BrowserDictationEvents,
    private readonly make: () => SpeechRecognitionLike | null = () => {
      const Ctor = speechCtor();
      return Ctor ? new Ctor() : null;
    },
  ) {}

  start(): boolean {
    if (this.closed) return false;
    return this.launch();
  }

  private launch(): boolean {
    const rec = this.make();
    if (!rec) {
      this.triggerFallback('unsupported');
      return false;
    }
    this.rec = rec;
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (this.closed || this.rec !== rec) return;
      if (!this.started) {
        this.started = true;
        this.on.ready();
      }
    };

    rec.onresult = (e) => {
      if (this.closed || this.rec !== rec) return;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const item = e.results[i];
        const transcript = item?.[0]?.transcript?.trim() ?? '';
        if (!transcript) continue;
        if (item!.isFinal) {
          this.lastInterim = '';
          this.on.words(asWritten(transcript), true);
        } else {
          interim = interim ? `${interim} ${transcript}` : transcript;
        }
      }
      if (interim) {
        const written = asWritten(interim);
        this.lastInterim = written;
        this.on.words(written, false);
      }
    };

    rec.onerror = (e) => {
      if (this.closed || this.rec !== rec) return;
      if (IGNORABLE_ERRORS.has(e.error)) return;
      if (e.error === 'aborted' && (this.stopping || this.closed)) return;
      if (DENIED_ERRORS.has(e.error)) {
        this.close();
        this.on.denied('Allow microphone access in your browser, then try again.');
        return;
      }
      this.triggerFallback(e.error || 'error');
    };

    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      if (this.closed) {
        this.finish();
        return;
      }
      if (this.stopping) {
        if (this.lastInterim) {
          const text = this.lastInterim;
          this.lastInterim = '';
          this.on.words(text, true);
        }
        this.finish();
        return;
      }
      // Mobile Chrome stops continuous recognition after short silence: restart seamlessly.
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null;
        if (!this.closed && !this.stopping) this.launch();
      }, 60);
    };

    try {
      rec.start();
      return true;
    } catch {
      this.triggerFallback('start-failed');
      return false;
    }
  }

  /** Stops listening and waits briefly for the browser to flush final words. */
  end(): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const rec = this.rec;
    if (!rec) {
      if (this.lastInterim) {
        const text = this.lastInterim;
        this.lastInterim = '';
        this.on.words(text, true);
      }
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const limit = setTimeout(() => {
        if (this.lastInterim) {
          const text = this.lastInterim;
          this.lastInterim = '';
          this.on.words(text, true);
        }
        this.close();
        resolve();
      }, 1_500);
      this.doneResolve = () => {
        clearTimeout(limit);
        resolve();
      };
      try {
        rec.stop();
      } catch {
        this.finish();
      }
    });
  }

  close(): void {
    this.closed = true;
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onstart = rec.onresult = rec.onspeechend = rec.onerror = rec.onend = null;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    }
    this.finish();
  }

  private triggerFallback(reason: string): void {
    disableBrowserSpeech();
    this.close();
    this.on.fallback(reason);
  }

  private finish(): void {
    const done = this.doneResolve;
    this.doneResolve = null;
    done?.();
  }
}

export interface BrowserDrillEvents {
  start(): void;
  heard(text: string, final: boolean): void;
  stop(silenceMs: number): void;
  fallback(reason: string): void;
}

/**
 * Browser speech listener for daily drills. Active only while it is the
 * student's turn (`floor === 'you'`), preventing interviewer audio echo and
 * avoiding mobile getUserMedia conflicts.
 */
export class BrowserDrillEar {
  private rec: SpeechRecognitionLike | null = null;
  private active = false;
  private speaking = false;
  private closed = false;
  private quietTimer: ReturnType<typeof setTimeout> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSpokeAt = 0;

  constructor(
    private readonly on: BrowserDrillEvents,
    private readonly make: () => SpeechRecognitionLike | null = () => {
      const Ctor = speechCtor();
      return Ctor ? new Ctor() : null;
    },
    /** Milliseconds of silence after a final chunk before marking the stretch ended. */
    private readonly pauseMs = 300,
  ) {}

  setActive(on: boolean): void {
    if (this.closed || this.active === on) return;
    this.active = on;
    if (on) this.launch();
    else this.pause();
  }

  close(): void {
    this.closed = true;
    this.active = false;
    this.pause();
  }

  private pause(): void {
    this.clearTimers();
    if (this.speaking) {
      this.speaking = false;
      this.on.stop(Math.max(0, Math.round(performance.now() - this.lastSpokeAt)));
    }
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onstart = rec.onresult = rec.onspeechend = rec.onerror = rec.onend = null;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    }
  }

  private clearTimers(): void {
    if (this.quietTimer) {
      clearTimeout(this.quietTimer);
      this.quietTimer = null;
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private finishStretch(): void {
    if (!this.speaking) return;
    this.speaking = false;
    const silence = Math.max(0, Math.round(performance.now() - this.lastSpokeAt));
    this.on.stop(Math.min(2_000, silence));
  }

  private launch(): void {
    if (this.closed || !this.active || this.rec) return;
    const rec = this.make();
    if (!rec) return this.fail('unsupported');
    this.rec = rec;
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      if (this.closed || !this.active || this.rec !== rec) return;
      let interim = '';
      let sawFinal = false;
      let anyText = false;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const item = e.results[i];
        const transcript = item?.[0]?.transcript?.trim() ?? '';
        if (!transcript) continue;
        anyText = true;
        if (!this.speaking) {
          this.speaking = true;
          this.on.start();
        }
        this.lastSpokeAt = performance.now();
        if (this.quietTimer) {
          clearTimeout(this.quietTimer);
          this.quietTimer = null;
        }
        if (item!.isFinal) {
          sawFinal = true;
          this.on.heard(asWritten(transcript), true);
        } else {
          interim = interim ? `${interim} ${transcript}` : transcript;
        }
      }
      if (interim) this.on.heard(asWritten(interim), false);
      else if (sawFinal && anyText) {
        this.quietTimer = setTimeout(() => {
          this.quietTimer = null;
          this.finishStretch();
        }, this.pauseMs);
      }
    };

    rec.onspeechend = () => {
      if (this.closed || this.rec !== rec) return;
      if (this.speaking && !this.quietTimer) {
        this.quietTimer = setTimeout(() => {
          this.quietTimer = null;
          this.finishStretch();
        }, this.pauseMs);
      }
    };

    rec.onerror = (e) => {
      if (this.closed || this.rec !== rec) return;
      if (IGNORABLE_ERRORS.has(e.error)) return;
      if (e.error === 'aborted' && !this.active) return;
      this.fail(e.error || 'error');
    };

    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      if (this.quietTimer) {
        clearTimeout(this.quietTimer);
        this.quietTimer = null;
      }
      this.finishStretch();
      if (!this.closed && this.active) {
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          this.launch();
        }, 80);
      }
    };

    try {
      rec.start();
    } catch {
      this.fail('start-failed');
    }
  }

  private fail(reason: string): void {
    if (!DENIED_ERRORS.has(reason)) disableBrowserSpeech();
    this.close();
    this.on.fallback(reason);
  }
}
