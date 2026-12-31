import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserDictation, browserSpeechAvailable } from './browserSpeech';
import { Dictation } from './dictation';
import type { Gear } from './useGear';

/** A "Speak" button for a text field: uses free browser speech when available, falling back to Amazon Transcribe automatically. */
export function useDictation(gear: Gear, add: (text: string) => void): { state: 'off' | 'opening' | 'on' | 'ending'; interim: string; problem: string | null; start: (question?: string) => Promise<void>; end: () => Promise<void>; cancel: () => void } {
  const [state, setState] = useState<'off' | 'opening' | 'on' | 'ending'>('off');
  const [interim, setInterim] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const current = useRef<Dictation | null>(null);
  const browser = useRef<BrowserDictation | null>(null);
  const put = useRef(add);
  put.current = add;
  const { openMic, closeMic, to, mute } = gear;

  const cancel = useCallback(() => {
    if (browser.current) {
      browser.current.close();
      browser.current = null;
      setInterim('');
      setState('off');
    }
    if (!current.current) return;
    to(null);
    current.current.close();
    current.current = null;
    closeMic();
    mute(false);
    setInterim('');
    setState('off');
  }, [closeMic, mute, to]);
  useEffect(
    () => () => {
      browser.current?.close();
      browser.current = null;
      current.current?.close();
      current.current = null;
    },
    [],
  );

  const startServer = useCallback(async (question?: string) => {
    if (current.current) return;
    const d = new Dictation({
      words: (text, done) => {
        if (current.current !== d) return;
        setInterim(done ? '' : text);
        if (done && text.trim()) put.current(text.trim());
      },
      trouble: (message) => current.current === d && setProblem(message),
    }, question);
    current.current = d;
    to(d);
    const ok = await openMic();
    if (current.current !== d) return;
    if (ok) setState('on');
    else {
      d.close();
      current.current = null;
      to(null);
      setState('off');
    }
  }, [openMic, to]);

  const start = useCallback(async (question?: string) => {
    if (current.current || browser.current) return;
    setProblem(null);
    setInterim('');
    setState('opening');

    if (browserSpeechAvailable()) {
      const b = new BrowserDictation({
        ready: () => {
          if (browser.current === b) setState('on');
        },
        words: (text, done) => {
          if (browser.current !== b) return;
          setInterim(done ? '' : text);
          if (done && text.trim()) put.current(text.trim());
        },
        denied: (message) => {
          if (browser.current !== b) return;
          browser.current = null;
          setInterim('');
          setProblem(message);
          setState('off');
        },
        fallback: () => {
          if (browser.current !== b) return;
          browser.current = null;
          setInterim('');
          void startServer(question);
        },
      });
      browser.current = b;
      if (b.start()) return;
      if (browser.current === b) browser.current = null;
    }

    await startServer(question);
  }, [startServer]);

  const end = useCallback(async () => {
    const b = browser.current;
    if (b) {
      setState('ending');
      await b.end();
      if (browser.current === b) cancel();
      return;
    }
    const d = current.current;
    if (!d) return;
    setState('ending');
    // Muting ends the stretch being spoken, if there is one.
    mute(true);
    await new Promise((r) => setTimeout(r, 60));
    await d.settled();
    if (current.current === d) cancel();
  }, [cancel, mute]);

  return { state, interim, problem: problem ?? gear.problem, start, end, cancel };
}
