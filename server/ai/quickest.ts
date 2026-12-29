/**
 * Asks one after another until somebody answers. The next is asked as soon as
 * the one before has failed, or once it has kept quiet for `waitMs`, and then
 * both are in the race. The first answer wins and the others are told to stop.
 */
export function quickest<T>(asks: ReadonlyArray<(signal: AbortSignal) => Promise<T>>, o: { waitMs: number; limitMs: number; signal?: AbortSignal }): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const running = new Map<number, AbortController>();
    let next = 0;
    let over = false;
    let timer: NodeJS.Timeout | undefined;
    let last: unknown = new Error('Nobody answered in time.');
    const end = (winner?: number) => {
      over = true;
      clearTimeout(timer);
      clearTimeout(limit);
      o.signal?.removeEventListener('abort', gaveUp);
      for (const [i, c] of running) if (i !== winner) c.abort();
    };
    const lose = (err: unknown) => {
      end();
      reject(err as Error);
    };
    const gaveUp = () => lose(o.signal!.reason);
    const limit = setTimeout(() => lose(last), o.limitMs);
    const start = () => {
      clearTimeout(timer);
      const i = next++;
      const stop = new AbortController();
      running.set(i, stop);
      asks[i]!(o.signal ? AbortSignal.any([o.signal, stop.signal]) : stop.signal).then(
        (v) => {
          if (over) return;
          end(i);
          resolve(v);
        },
        (err: unknown) => {
          if (over) return;
          last = err;
          running.delete(i);
          if (next < asks.length) start();
          else if (!running.size) lose(err);
        },
      );
      if (next < asks.length) timer = setTimeout(start, o.waitMs);
    };
    if (!asks.length) return lose(last);
    if (o.signal?.aborted) return gaveUp();
    o.signal?.addEventListener('abort', gaveUp, { once: true });
    start();
  });
}
