/**
 * Connections to the AI providers, kept open between requests. A new TLS
 * connection costs 100 to 300 ms, which a student hears as hesitation.
 */

import { Agent, fetch as undiciFetch, type RequestInit, type Response } from 'undici';

const agent = new Agent({
  keepAliveTimeout: 55_000,
  keepAliveMaxTimeout: 120_000,
  connections: 128,
  pipelining: 1,
  connect: { timeout: 4_000 },
});

export const aiFetch = (url: string, init: RequestInit = {}): Promise<Response> => undiciFetch(url, { ...init, dispatcher: agent });

/** Opens a connection ahead of time. Failure does not matter. */
export async function warm(url: string): Promise<void> {
  try {
    const r = await undiciFetch(url, { method: 'HEAD', dispatcher: agent, signal: AbortSignal.timeout(4_000) });
    await r.body?.cancel();
  } catch {
    /* the real request will say what is wrong */
  }
}

/** Stops at the deadline or when the caller gives up, whichever is first. */
export function deadline(ms: number, signal?: AbortSignal): AbortSignal {
  // A fraction of a millisecond is an error here.
  const timer = AbortSignal.timeout(Math.ceil(ms));
  return signal ? AbortSignal.any([signal, timer]) : timer;
}

/** For the end of the process. Whatever is still being answered is given up. */
export const closeConnections = (): Promise<void> => agent.destroy();
