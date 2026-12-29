/**
 * The fair play check of one interview, from the first look in front of the
 * door to the end of the last round. Before a round it only helps the student
 * to sit well. While one runs, what it notices goes to the room.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WatchLevel } from '../../../shared/watch';
import type { Room } from '../../voice/room';
import { Sight } from '../../watch/sight';
import { Watcher, type WatchView } from '../../watch/watcher';
import type { Camera } from './useCamera';

export interface Watch extends WatchView {
  level: WatchLevel | null;
  /** The camera check: `failed` when it cannot run on this device. */
  check: 'off' | 'starting' | 'on' | 'failed';
  /** What just happened, said for a few seconds: they came back to the page, or pasted text. */
  just: 'left' | 'pasted' | null;
  begin: (room: Room) => void;
  end: () => void;
  typing: (on: boolean) => void;
  pasted: () => void;
}

const TICK = 500;
/** What the camera saw goes to the server this often. */
const REPORT = 5_000;
const JUST_MS = 7_000;

export function useWatch(level: WatchLevel | null, camera: Camera): Watch {
  const [view, setView] = useState<WatchView>({ sees: null, now: null });
  const [watcher] = useState(() => {
    const w: Watcher = new Watcher(level === 'camera', () => setView(w.view));
    return w;
  });
  const [check, setCheck] = useState<Watch['check']>('off');
  const [just, setJust] = useState<Watch['just']>(null);
  const quiet = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const room = useRef<Room | null>(null);
  const seen = useRef<'on' | 'off' | 'failed'>('off');

  const say = useCallback((what: Watch['just']) => {
    if (!room.current) return;
    setJust(what);
    clearTimeout(quiet.current);
    quiet.current = setTimeout(() => setJust(null), JUST_MS);
  }, []);
  useEffect(() => () => clearTimeout(quiet.current), []);

  // The page itself.
  useEffect(() => {
    if (!level) return;
    let reported = Date.now();
    const sight = () => {
      if (document.hidden) return watcher.hidden(Date.now());
      watcher.shown(Date.now());
      say('left');
    };
    const focus = () => watcher.focused(document.hasFocus());
    const tick = setInterval(() => {
      const now = Date.now();
      watcher.tick(now);
      if (level !== 'camera' || !room.current || now - reported < REPORT) return;
      reported = now;
      room.current.seen(seen.current, watcher.spent());
    }, TICK);
    focus();
    document.addEventListener('visibilitychange', sight);
    window.addEventListener('blur', focus);
    window.addEventListener('focus', focus);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', sight);
      window.removeEventListener('blur', focus);
      window.removeEventListener('focus', focus);
    };
  }, [level, watcher, say]);

  // The camera picture.
  const { on, video } = camera;
  const looking = level === 'camera' && on;
  useEffect(() => {
    if (!looking) return;
    let gone = false;
    let sight: Sight | null = null;
    const failed = () => {
      if (!gone) setCheck('failed');
    };
    setCheck('starting');
    Sight.open(video, { look: (l) => watcher.look(l), failed }).then((s) => {
      if (gone) return s.close();
      sight = s;
      setCheck('on');
    }, failed);
    return () => {
      gone = true;
      sight?.close();
      setCheck('off');
    };
  }, [looking, video, watcher]);
  useEffect(() => {
    seen.current = check === 'failed' ? 'failed' : on ? 'on' : 'off';
    watcher.power(on, check !== 'failed');
  }, [on, check, watcher]);

  const begin = useCallback((r: Room) => {
    if (!level) return;
    room.current = r;
    watcher.begin(Date.now(), (n) => r.notice(n));
  }, [level, watcher]);
  const end = useCallback(() => {
    watcher.end(Date.now());
    room.current = null;
    setJust(null);
  }, [watcher]);
  const typing = useCallback((yes: boolean) => {
    watcher.typing = yes;
  }, [watcher]);
  const pasted = useCallback(() => {
    if (!level) return;
    watcher.pasted(Date.now());
    say('pasted');
  }, [level, watcher, say]);
  return useMemo(() => ({ ...view, level, check, just, begin, end, typing, pasted }), [view, level, check, just, begin, end, typing, pasted]);
}
