import { useCallback, useEffect, useRef, useState } from 'react';
import { api, words } from './client';

/** The last answer for each address, so going back to a page shows it at once. */
const kept = new Map<string, unknown>();
export const forgetAnswers = (): void => kept.clear();

export interface Answer<T> {
  data: T | null;
  /** Null when all is well. With `data` present, what is shown is older than it could be. */
  problem: string | null;
  loading: boolean;
  reload: () => Promise<void>;
  /** Change what is shown without asking again. */
  set: (change: (now: T) => T) => void;
}

/** Reads an address and keeps it fresh. `null` reads nothing. */
export function useApi<T>(path: string | null): Answer<T> {
  const [state, setState] = useState<{ path: string | null; data: T | null; problem: string | null; loading: boolean }>(() => ({
    path, data: path ? ((kept.get(path) as T | undefined) ?? null) : null, problem: null, loading: Boolean(path),
  }));
  const now = useRef(path);
  now.current = path;

  const read = useCallback(async (signal?: AbortSignal) => {
    if (!path) return;
    try {
      const data = await api.get<T>(path, signal);
      kept.set(path, data);
      if (now.current === path) setState({ path, data, problem: null, loading: false });
    } catch (err) {
      if (signal?.aborted || now.current !== path) return;
      setState((s) => ({ path, data: s.path === path ? s.data : null, problem: words(err), loading: false }));
    }
  }, [path]);

  useEffect(() => {
    const stop = new AbortController();
    setState((s) => (s.path === path && s.data ? { ...s, loading: true } : { path, data: path ? ((kept.get(path) as T | undefined) ?? null) : null, problem: null, loading: Boolean(path) }));
    void read(stop.signal);
    return () => stop.abort();
  }, [path, read]);

  const set = useCallback((change: (now: T) => T) => {
    setState((s) => {
      if (!s.data || !s.path) return s;
      const data = change(s.data);
      kept.set(s.path, data);
      return { ...s, data };
    });
  }, []);
  const reload = useCallback(() => read(), [read]);
  // Until the effect has run, the state still belongs to the address before.
  const fresh = state.path === path;
  return { data: fresh ? state.data : path ? ((kept.get(path) as T | undefined) ?? null) : null, problem: fresh ? state.problem : null, loading: fresh ? state.loading : Boolean(path), reload, set };
}

/** Runs one action at a time and keeps its problem in words. */
export function useAction(): { busy: boolean; problem: string | null; field: string | null; run: (work: () => Promise<unknown>) => Promise<boolean>; clear: () => void } {
  const [state, setState] = useState<{ busy: boolean; problem: string | null; field: string | null }>({ busy: false, problem: null, field: null });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    setState({ busy: true, problem: null, field: null });
    try {
      await work();
      if (alive.current) setState({ busy: false, problem: null, field: null });
      return true;
    } catch (err) {
      if (alive.current) setState({ busy: false, problem: words(err), field: (err as { field?: string }).field ?? null });
      return false;
    }
  }, []);
  const clear = useCallback(() => setState({ busy: false, problem: null, field: null }), []);
  return { ...state, run, clear };
}
