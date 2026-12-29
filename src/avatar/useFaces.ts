/** Brings the faces to life while the student gets ready, and takes them away again with the page. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Panelist } from '../../shared/panel';
import type { Sound } from '../voice/sound';
import { facesMove, type Moment } from './face';
import type { Stage } from './stage';

export interface Faces {
  /** Whose living face can be seen. The others show their photograph. */
  alive: ReadonlySet<Panelist>;
  /** Where a face is drawn. Null when that place goes. */
  seat: (who: Panelist, at: HTMLElement | null) => void;
  show: (moment: Moment) => void;
  /** Before somebody speaks: waits a little for heads that are nearly there, and lets lips follow this voice. */
  begin: (sound: Sound | null) => Promise<void>;
  end: () => void;
}

/** A start may take this much longer for the sake of the faces. */
const PATIENCE_MS = 5_000;

export function useFaces(people: readonly Panelist[]): Faces {
  const stage = useRef<Stage | null>(null);
  const seats = useRef(new Map<Panelist, HTMLElement>());
  const [alive, setAlive] = useState<ReadonlySet<Panelist>>(() => new Set());
  const who = [...new Set(people)].join(' ');

  useEffect(() => {
    if (!facesMove()) return;
    let gone = false;
    let mine: Stage | null = null;
    import('./stage').then(({ Stage, fetchLips }) => {
      if (gone) return;
      fetchLips();
      stage.current = mine = new Stage((now) => !gone && setAlive(now));
      for (const [p, at] of seats.current) mine.seat(p, at);
      mine.prepare(who.split(' ') as Panelist[]);
    }).catch((err) => console.warn('The faces stay photographs:', err));
    return () => {
      gone = true;
      mine?.close();
      stage.current = null;
      setAlive(new Set());
    };
  }, [who]);

  const seat = useCallback((p: Panelist, at: HTMLElement | null) => {
    if (at) seats.current.set(p, at);
    else seats.current.delete(p);
    stage.current?.seat(p, at);
  }, []);
  const show = useCallback((m: Moment) => stage.current?.show(m), []);
  const begin = useCallback(async (sound: Sound | null) => {
    const s = stage.current;
    if (!s) return;
    if (sound) await s.hear(sound);
    await s.ready(PATIENCE_MS);
    s.busy(true);
  }, []);
  const end = useCallback(() => stage.current?.busy(false), []);
  return useMemo(() => ({ alive, seat, show, begin, end }), [alive, seat, show, begin, end]);
}
