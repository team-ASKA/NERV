import { useCallback, useEffect, useRef, useState } from 'react';
import { Dictation } from './dictation';
import type { Gear } from './useGear';

/** A "Speak" button for a text field: words go in as they are recognised. */
export function useDictation(gear: Gear, add: (text: string) => void): { state: 'off' | 'opening' | 'on' | 'ending'; interim: string; problem: string | null; start: (question?: string) => Promise<void>; end: () => Promise<void>; cancel: () => void } {
  const [state, setState] = useState<'off' | 'opening' | 'on' | 'ending'>('off');
  const [interim, setInterim] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const current = useRef<Dictation | null>(null);
  const put = useRef(add);
  put.current = add;
  const { openMic, closeMic, to, mute } = gear;

  const cancel = useCallback(() => {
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
      current.current?.close();
      current.current = null;
    },
    [],
  );

  const start = useCallback(async (question?: string) => {
    if (current.current) return;
    setProblem(null);
    setInterim('');
    setState('opening');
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

  const end = useCallback(async () => {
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
