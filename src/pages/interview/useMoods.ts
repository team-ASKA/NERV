/**
 * Whether the interviewer notices how the student comes across, and the reader
 * of their face behind it. The voice is read by the listener (src/voice) and
 * the words by the server. The student can switch all of it off.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Expressions } from '../../mood/expressions';
import type { Room } from '../../voice/room';
import type { Camera } from './useCamera';

export interface Moods {
  /** The institute allows it. */
  offered: boolean;
  /** And the student leaves it on. */
  on: boolean;
  set: (on: boolean) => void;
  /** Whether the face is read as well as the voice. */
  face: 'off' | 'starting' | 'on' | 'failed';
  begin: (room: Room) => void;
  end: () => void;
}

const KEY = 'nerv-moods';
/** Their choice, remembered on this device. */
function wasOff(): boolean {
  try {
    return localStorage.getItem(KEY) === 'off';
  } catch {
    return false;
  }
}

export function useMoods(offered: boolean, camera: Camera): Moods {
  const [off, setOff] = useState(wasOff);
  const [face, setFace] = useState<Moods['face']>('off');
  const reader = useRef<Expressions | null>(null);
  const room = useRef<{ room: Room; leave: () => void } | null>(null);
  const on = offered && !off;

  const set = useCallback((yes: boolean) => {
    setOff(!yes);
    try {
      localStorage.setItem(KEY, yes ? 'on' : 'off');
    } catch {
      // Not remembered, then.
    }
  }, []);

  const { on: cameraOn, video } = camera;
  const reading = on && cameraOn;
  useEffect(() => {
    if (!reading) return;
    let gone = false;
    const failed = () => {
      reader.current = null;
      if (!gone) setFace('failed');
    };
    setFace('starting');
    Expressions.open(video, { look: (parts) => room.current?.room.look(parts), failed }).then((r) => {
      if (gone) return r.close();
      reader.current = r;
      r.want(room.current?.room.read().talking ?? false);
      setFace('on');
    }, failed);
    return () => {
      gone = true;
      reader.current?.close();
      reader.current = null;
      setFace('off');
    };
  }, [reading, video]);

  const end = useCallback(() => {
    room.current?.leave();
    room.current = null;
    reader.current?.want(false);
  }, []);
  const begin = useCallback((r: Room) => {
    end();
    // A face says something about an answer only while they give it.
    room.current = { room: r, leave: r.subscribe(() => reader.current?.want(r.read().talking)) };
  }, [end]);
  useEffect(() => end, [end]);
  return useMemo(() => ({ offered, on, set, face, begin, end }), [offered, on, set, face, begin, end]);
}
