import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface Camera {
  on: boolean;
  problem: string | null;
  toggle: () => void;
  /** Give this to a video element: it shows the student. */
  view: (el: HTMLVideoElement | null) => void;
  /** The element that shows them at the moment. */
  video: () => HTMLVideoElement | null;
}

/** The student's own picture, shown only to them. It is never recorded and never leaves the device. */
export function useCamera(): Camera {
  const stream = useRef<MediaStream | null>(null);
  const el = useRef<HTMLVideoElement | null>(null);
  const alive = useRef(true);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const stop = useCallback(() => {
    for (const t of stream.current?.getTracks() ?? []) t.stop();
    stream.current = null;
    if (alive.current) setOn(false);
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop();
    };
  }, [stop]);

  const toggle = useCallback(() => {
    if (stream.current) return stop();
    setProblem(null);
    const get = navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    if (!get) return setProblem('This browser cannot use a camera here.');
    get.then(
      (s) => {
        if (!alive.current) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        for (const t of s.getVideoTracks()) {
          t.onended = () => {
            stop();
            if (alive.current) setProblem('The camera was disconnected, or another app took it.');
          };
        }
        if (el.current) el.current.srcObject = s;
        setOn(true);
      },
      (err: DOMException) => {
        if (!alive.current) return;
        setProblem(err.name === 'NotAllowedError' ? 'The camera is blocked for this site. Allow it from the icon beside the web address. The interview works without it.' : 'The camera did not start. Another app may be using it. The interview works without it.');
      },
    );
  }, [stop]);
  const view = useCallback((v: HTMLVideoElement | null) => {
    el.current = v;
    if (v && stream.current) v.srcObject = stream.current;
  }, []);
  const video = useCallback(() => el.current, []);
  return useMemo(() => ({ on, problem, toggle, view, video }), [on, problem, toggle, view, video]);
}
