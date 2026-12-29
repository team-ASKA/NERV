import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './client';

/** Never answers. Stops when it is told to, like a real request on a dead connection. */
const silent = () => vi.fn((_url: string, o: { signal: AbortSignal }) => new Promise<Response>((_, no) => o.signal.addEventListener('abort', () => no(new Error('stopped')))));
const answers = (status: number, body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a connection that is dead without saying so', () => {
  it('is given up, and something that only reads is asked for again', async () => {
    const fetching = silent();
    fetching.mockImplementationOnce(silent()).mockImplementationOnce(answers(200, { fine: true }) as never);
    vi.stubGlobal('fetch', fetching);
    const answer = api.get('/learn');
    await vi.advanceTimersByTimeAsync(17_000);
    expect(await answer).toEqual({ fine: true });
    expect(fetching).toHaveBeenCalledTimes(2);
  });
  it('ends in words within a minute', async () => {
    vi.stubGlobal('fetch', silent());
    const answer = api.get('/learn').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await answer).toMatchObject({ code: 'offline', message: 'No connection. Check your internet and try again.' });
  });
  it('never sends a change twice', async () => {
    const fetching = silent();
    vi.stubGlobal('fetch', fetching);
    const answer = api.post('/interviews').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(99_000);
    expect(fetching).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await answer).toMatchObject({ code: 'offline' });
    expect(fetching).toHaveBeenCalledTimes(1);
  });
  it('is not waited for when the page has gone', async () => {
    const fetching = silent();
    vi.stubGlobal('fetch', fetching);
    const page = new AbortController();
    const answer = api.get('/learn', page.signal).catch((e: unknown) => e);
    page.abort();
    expect(await answer).toBeInstanceOf(Error);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetching).toHaveBeenCalledTimes(1);
  });
});

describe('answers', () => {
  it('shows the server’s own words, and which field they are about', async () => {
    vi.stubGlobal('fetch', answers(400, { error: { code: 'validation', message: 'Enter a name.', retryable: false, field: 'name' } }));
    await expect(api.post('/teach/students')).rejects.toMatchObject({ code: 'validation', status: 400, field: 'name', message: 'Enter a name.' });
  });
  it('asks again while the server is restarting', async () => {
    const fetching = vi.fn(answers(200, { fine: true })).mockImplementationOnce(answers(502, 'not ours') as never);
    vi.stubGlobal('fetch', fetching);
    const answer = api.get('/learn');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await answer).toEqual({ fine: true });
  });
});
