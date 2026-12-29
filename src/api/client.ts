/**
 * Talking to our own API. Signing in is a cookie the page cannot read, so there
 * is no token here to lose.
 */

export type ProblemCode =
  | 'validation' | 'unauthorized' | 'mfa_required' | 'mfa_setup_required' | 'forbidden' | 'no_access' | 'consent_required' | 'device_required'
  | 'not_found' | 'conflict' | 'payload_too_large' | 'quota' | 'rate_limited' | 'internal' | 'upstream' | 'unavailable' | 'offline';

/** Something went wrong, in words that can be shown as they are. */
export class ApiProblem extends Error {
  constructor(
    message: string,
    readonly code: ProblemCode,
    readonly status = 0,
    readonly retryAfterSeconds?: number,
    /** Which input it is about, by the name the API gives it. */
    readonly field?: string,
  ) {
    super(message);
  }
}

/** Arranged by the session: what to do when access changes under our feet. */
export const watch: {
  /** Signed out, paused, or a second factor is wanted now. */
  accessChanged: (p: ApiProblem) => void;
  /** Proves this device again. True when it may carry on. */
  prove: () => Promise<boolean>;
} = { accessChanged: () => undefined, prove: async () => false };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const CHANGED = new Set<ProblemCode>(['unauthorized', 'mfa_required', 'mfa_setup_required', 'no_access', 'consent_required']);

async function problemOf(r: Response): Promise<ApiProblem> {
  const body = (await r.json().catch(() => null)) as { error?: { code: ProblemCode; message: string; retryAfterSeconds?: number; field?: string } } | null;
  if (body?.error) return new ApiProblem(body.error.message, body.error.code, r.status, body.error.retryAfterSeconds, body.error.field);
  // Something in front of the server answered: it is restarting, most likely.
  return new ApiProblem('NERV is not answering. Try again in a moment.', 'unavailable', r.status);
}

/**
 * Milliseconds without any answer, after which the connection counts as dead. Browsers wait for minutes. A change
 * is given longer than the server ever takes, because it is not sent again.
 */
const PATIENCE = { read: 15_000, change: 100_000 };

async function send(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  for (let n = 0; ; n++) {
    let r: Response | null = null;
    const stop = new AbortController();
    const giveUp = () => stop.abort();
    if (signal?.aborted) giveUp();
    signal?.addEventListener('abort', giveUp, { once: true });
    const limit = setTimeout(giveUp, method === 'GET' ? PATIENCE.read : PATIENCE.change);
    try {
      r = await fetch(`/api/v1${path}`, {
        method,
        signal: stop.signal,
        credentials: 'same-origin',
        ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      });
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      clearTimeout(limit);
    }
    // Reading twice is harmless. Anything that changes something is sent once.
    if (method === 'GET' && n < 2 && (!r || [502, 503, 504].includes(r.status))) {
      await wait(400 * (n + 1) ** 2);
      continue;
    }
    if (!r) throw new ApiProblem('No connection. Check your internet and try again.', 'offline');
    return r;
  }
}

/** The raw response, for files and sound. */
export async function request(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  let r = await send(method, path, body, signal);
  if (r.ok) return r;
  let p = await problemOf(r);
  if (p.code === 'device_required' && (await watch.prove().catch(() => false))) {
    r = await send(method, path, body, signal);
    if (r.ok) return r;
    p = await problemOf(r);
  }
  // A wrong password while signing in says "unauthorized" too, and changes nothing.
  if ((CHANGED.has(p.code) || p.code === 'device_required') && !path.startsWith('/auth/')) watch.accessChanged(p);
  throw p;
}

const json = async <T>(r: Response): Promise<T> => (r.status === 204 ? undefined : r.json()) as Promise<T>;

export const api = {
  get: async <T>(path: string, signal?: AbortSignal): Promise<T> => json<T>(await request('GET', path, undefined, signal)),
  post: async <T = unknown>(path: string, body: unknown = {}): Promise<T> => json<T>(await request('POST', path, body)),
  patch: async <T = unknown>(path: string, body: unknown): Promise<T> => json<T>(await request('PATCH', path, body)),
  put: async <T = unknown>(path: string, body: unknown): Promise<T> => json<T>(await request('PUT', path, body)),
  delete: async <T = unknown>(path: string, body?: unknown): Promise<T> => json<T>(await request('DELETE', path, body)),
};

/** Saves an answer of the API as a file. */
export async function download(path: string, name: string): Promise<void> {
  const r = await request('GET', path);
  saveFile(await r.blob(), name);
}

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

/** Text for the person, whatever was thrown. */
export const words = (err: unknown): string => (err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.');
