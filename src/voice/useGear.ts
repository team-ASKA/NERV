/**
 * The sound and the microphone of one page. Both are opened by a tap, because
 * browsers insist, and both are closed when the page goes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tone } from '../../shared/mood';
import { MicProblem, NoOutput, Sound, type Ears } from './sound';

/** Whoever the student is talking to: an interview, or a practice answer. */
export interface Listener {
  start(): void;
  sound(packet: Uint8Array): void;
  /** How their voice sounded. An interview wants to know, dictation does not. */
  tone?(tone: Tone): void;
  stop(silence: number): void;
}

export type Mic = 'off' | 'opening' | 'ready' | 'problem';

export interface Gear {
  mic: Mic;
  /** Why there is no microphone, in words. */
  problem: string | null;
  /** They have been heard speaking since the microphone opened. */
  heard: boolean;
  /** The microphone is on and gives nothing at all: muted, most likely. */
  dead: boolean;
  /** The browser stopped all sound: a phone call, usually. */
  paused: boolean;
  /** Null when this browser cannot play sound this way. */
  openSound: () => Promise<Sound | null>;
  openMic: () => Promise<boolean>;
  closeMic: () => void;
  resume: () => void;
  to: (on: Listener | null) => void;
  /** Harder to set off, while the interviewer talks. */
  strict: (on: boolean) => void;
  mute: (on: boolean) => void;
  /** Give this to an element: it gets the loudness as `--level`, 0 to 1, without rendering. */
  meter: (el: HTMLElement | null) => void;
}

/** A working microphone is never this quiet for this long. */
const NOTHING = 0.0015;
const DEAD_MS = 10_000;

export function useGear(): Gear {
  const sound = useRef<Sound | null>(null);
  const opening = useRef<Promise<Sound | null> | null>(null);
  const noOutput = useRef(false);
  const ears = useRef<Ears | null>(null);
  const listener = useRef<Listener | null>(null);
  const meterOn = useRef<HTMLElement | null>(null);
  const alive = useRef(true);
  const speaking = useRef(false);
  const muted = useRef(false);
  const strictOn = useRef(false);
  const lastSound = useRef(0);
  const [state, setState] = useState<{ mic: Mic; problem: string | null; heard: boolean; dead: boolean; paused: boolean }>({ mic: 'off', problem: null, heard: false, dead: false, paused: false });

  /** The microphone is gone, so nothing will say that they stopped. */
  const cutOff = useCallback(() => {
    ears.current?.close();
    ears.current = null;
    if (speaking.current) listener.current?.stop(0);
    speaking.current = false;
  }, []);

  const closeMic = useCallback(() => {
    cutOff();
    if (alive.current) setState((s) => ({ ...s, mic: 'off', problem: null, dead: false }));
  }, [cutOff]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      ears.current?.close();
      ears.current = null;
      sound.current?.close();
      sound.current = null;
      opening.current = null;
    };
  }, []);

  const openSound = useCallback((): Promise<Sound | null> => {
    if (sound.current) {
      if (sound.current.paused) void sound.current.resume().catch(() => undefined);
      return Promise.resolve(sound.current);
    }
    opening.current ??= Sound.open().then(
      (s) => {
        opening.current = null;
        if (!alive.current) {
          s.close();
          return null;
        }
        sound.current = s;
        s.onPaused = (paused) => alive.current && setState((v) => (v.paused === paused ? v : { ...v, paused }));
        return s;
      },
      (err: unknown) => {
        opening.current = null;
        noOutput.current = err instanceof NoOutput;
        return null;
      },
    );
    return opening.current;
  }, []);

  const openMic = useCallback(async (): Promise<boolean> => {
    if (ears.current) return true;
    setState((s) => ({ ...s, mic: 'opening', problem: null, dead: false }));
    const s = await openSound();
    if (!alive.current) return false;
    if (!s) {
      const problem = typeof AudioWorkletNode === 'undefined'
        ? 'This browser cannot use sound here. Try the newest Chrome or Safari, or type your answers.'
        : noOutput.current
          ? 'No speaker or headphones answered. Connect them and try again, or type your answers.'
          : 'The sound did not start. Check your internet and try again, or reload the page.';
      setState((v) => ({ ...v, mic: 'problem', problem }));
      return false;
    }
    let retried = false;
    const open = async (): Promise<boolean> => {
      try {
        const e = await s.listen({
          start: () => {
            setState((v) => (v.heard ? v : { ...v, heard: true }));
            speaking.current = true;
            listener.current?.start();
          },
          sound: (p) => listener.current?.sound(p),
          tone: (t) => listener.current?.tone?.(t),
          stop: (silence) => {
            speaking.current = false;
            listener.current?.stop(silence);
          },
          level: (loud) => {
            meterOn.current?.style.setProperty('--level', String(Math.min(1, loud * 1.6)));
            const now = performance.now();
            if (loud > NOTHING || muted.current) lastSound.current = now;
            const dead = now - lastSound.current > DEAD_MS;
            setState((v) => (v.dead === dead ? v : { ...v, dead }));
          },
          lost: () => {
            cutOff();
            if (!alive.current) return;
            // Headphones pulled out: the browser has another microphone in a moment.
            if (!retried) {
              retried = true;
              setState((v) => ({ ...v, mic: 'opening' }));
              setTimeout(() => alive.current && void open(), 600);
            } else setState((v) => ({ ...v, mic: 'problem', problem: 'The microphone was disconnected. Connect it again, or type your answers.' }));
          },
        });
        if (!alive.current) {
          e.close();
          return false;
        }
        ears.current = e;
        lastSound.current = performance.now();
        if (muted.current) e.mute(true);
        if (strictOn.current) e.strict(true);
        setState((v) => ({ ...v, mic: 'ready', problem: null, dead: false }));
        return true;
      } catch (err) {
        if (alive.current) setState((v) => ({ ...v, mic: 'problem', problem: err instanceof MicProblem ? err.message : 'The microphone did not start. Reload the page and try again, or type your answers.' }));
        return false;
      }
    };
    return open();
  }, [openSound, cutOff]);

  const rest = useMemo(
    () => ({
      resume: () => void sound.current?.resume().catch(() => undefined),
      to: (on: Listener | null) => {
        listener.current = on;
      },
      strict: (on: boolean) => {
        strictOn.current = on;
        ears.current?.strict(on);
      },
      mute: (on: boolean) => {
        if (muted.current === on) return;
        muted.current = on;
        ears.current?.mute(on);
      },
      meter: (el: HTMLElement | null) => {
        meterOn.current = el;
      },
    }),
    [],
  );
  return useMemo(() => ({ ...state, openSound, openMic, closeMic, ...rest }), [state, openSound, openMic, closeMic, rest]);
}
