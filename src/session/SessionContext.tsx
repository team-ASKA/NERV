/** Who is signed in. The screens follow this; the server enforces it on every request. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Me, MeView, Site } from '../../shared/views';
import { ApiProblem, api, watch, words } from '../api/client';
import { connectDevice, setDeviceOwner } from '../api/device';
import { forgetAnswers } from '../api/useApi';
import { useToast } from '../components/ui';

interface Session {
  me: Me | null;
  site: Site;
  /** True until the first answer. */
  loading: boolean;
  problem: string | null;
  /** They left on purpose, so whoever signs in next does not start on their page. */
  left: { said?: string } | null;
  refresh: () => Promise<Me | null>;
  /** They have just signed in, joined or changed the password here. The other tabs follow. */
  arrive: () => Promise<Me | null>;
  /** The same, when they have to be signed in now. An error in words when they are not. */
  enter: () => Promise<Me>;
  signOut: () => Promise<void>;
  /** The account itself is gone. `said` is shown on the page that comes next. */
  gone: (said: string) => void;
}

const Context = createContext<Session | null>(null);
/** Tells the other tabs of this browser. */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('nerv-session');

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<Session, 'me' | 'site' | 'loading' | 'problem' | 'left'>>({ me: null, site: { resetByEmail: false, support: '' }, loading: true, problem: null, left: null });
  const who = useRef<string | null>(null);
  const asking = useRef<Promise<Me | null> | null>(null);
  /** Counts the questions to the server: only the answer to the newest one is used. */
  const turn = useRef(0);
  const toast = useToast();

  /** Someone else, or nobody: nothing of the last person stays on this page. */
  const turnTo = useCallback((me: Me | null) => {
    if (who.current !== (me?.id ?? null)) forgetAnswers();
    who.current = me?.id ?? null;
    setDeviceOwner(me?.needsDevice ? me.id : null, me?.deviceFor);
  }, []);

  const ask = useCallback((): Promise<Me | null> => {
    const mine = ++turn.current;
    asking.current = (async () => {
      try {
        const { me, site } = await api.get<MeView>('/me');
        if (turn.current !== mine) return me;
        turnTo(me);
        setState((s) => ({ me, site, loading: false, problem: null, left: me ? null : s.left }));
        return me;
      } catch (err) {
        if (turn.current === mine) setState((s) => ({ ...s, loading: false, problem: words(err) }));
        return null;
      } finally {
        if (turn.current === mine) asking.current = null;
      }
    })();
    return asking.current;
  }, [turnTo]);
  const refresh = useCallback(() => asking.current ?? ask(), [ask]);
  const arrive = useCallback(() => {
    channel?.postMessage('changed');
    return ask();
  }, [ask]);

  const enter = useCallback(async () => {
    const me = await arrive();
    // No answer, or a browser that threw the cookie away.
    if (!me) throw new Error('You are signed in, but this page could not open. Load it again. If that does not help, allow cookies for this site or use another browser.');
    return me;
  }, [arrive]);

  const leave = useCallback((said?: string) => {
    turn.current += 1;
    asking.current = null;
    turnTo(null);
    setState((s) => ({ ...s, me: null, loading: false, problem: null, left: { said } }));
  }, [turnTo]);
  const gone = useCallback((said?: string) => {
    channel?.postMessage('left');
    leave(said);
  }, [leave]);
  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      // "Unauthorized" means that it was over already.
      if (!(err instanceof ApiProblem && err.status === 401)) return toast.error('NERV could not be reached, so you are still signed in. Try again.');
    }
    gone();
  }, [gone, toast]);

  useEffect(() => {
    watch.accessChanged = () => void refresh();
    watch.prove = async () => (await connectDevice()) === 'active';
    const told = (e: MessageEvent) => (e.data === 'left' ? leave() : void ask());
    channel?.addEventListener('message', told);
    void refresh();
    return () => channel?.removeEventListener('message', told);
  }, [refresh, ask, leave]);

  const value = useMemo(() => ({ ...state, refresh, arrive, enter, signOut, gone }), [state, refresh, arrive, enter, signOut, gone]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSession(): Session {
  const s = useContext(Context);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

/** Where each kind of account starts. */
export function homeOf(me: Me | null): string {
  if (!me) return '/login';
  if (me.platformAdmin) return '/admin';
  if (me.platformRole === 'reviewer') return '/admin/questions';
  if (me.role === 'owner' || me.role === 'teacher') return '/teach';
  if (me.role === 'student') return '/dashboard';
  return '/join';
}
