/**
 * Server-side Supabase client for the API routes.
 *
 * Uses the service-role key, which is why this file can only ever be imported
 * from `api/` — it must never reach a bundle the browser downloads. Reads and
 * writes here are already scoped by the verified uid from `_lib/auth`, so
 * bypassing RLS is deliberate rather than accidental.
 *
 * The API talks to Postgres through PostgREST rather than a direct connection:
 * serverless instances scale out faster than a Postgres connection limit can
 * absorb, and a few hundred concurrent uploads holding sockets is the classic
 * way to take the database down. The worker, which is a fixed set of
 * long-lived processes, uses `pg` directly.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { localClient } from './localDb.js';

export const RESUME_BUCKET = process.env.RESUME_BUCKET ?? 'resumes';

let client: SupabaseClient | null = null;

function secretKey(): string {
  // Canonical SUPABASE_SECRET_KEY with legacy SERVICE_ROLE alias. Blank
  // strings never select a project; conflicting values are rejected loudly.
  const canonical = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
  const legacy = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (canonical && legacy && canonical !== legacy) {
    throw new Error('SUPABASE_SECRET_KEY and SUPABASE_SERVICE_ROLE_KEY disagree; set only the canonical key.');
  }
  return canonical || legacy;
}

function remoteConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && secretKey());
}

/**
 * Which data backend serves application data.
 *
 * `supabase` only when explicitly selected (DATA_BACKEND=supabase) or when a
 * project is configured and the backend is not forced local. Everything else —
 * including a laptop with no Supabase project at all — uses the file-backed
 * local store, so the product runs end to end with only a model key.
 */
export function dataBackend(): 'supabase' | 'local' {
  const forced = (process.env.DATA_BACKEND ?? '').trim().toLowerCase();
  if (forced === 'local') return 'local';
  if (forced === 'supabase') return 'supabase';
  return remoteConfigured() ? 'supabase' : 'local';
}

export function isLocalData(): boolean {
  return dataBackend() === 'local';
}

/** True when application data can be read and written (remote or local). */
export function hasSupabase(): boolean {
  if (isLocalData()) {
    // The local store is a single-machine backend; never in production builds.
    return !(process.env.VERCEL_ENV === 'production');
  }
  return remoteConfigured();
}

export function admin(): SupabaseClient {
  if (isLocalData()) return localClient() as unknown as SupabaseClient;
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = secretKey();
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set on the server.');
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

/**
 * Storage path for an upload. Derived from the verified uid and the content
 * hash — never from client input — so a caller cannot write outside their own
 * prefix or overwrite another user's object.
 */
export function resumePath(uid: string, contentHash: string): string {
  return `${uid}/${contentHash}.pdf`;
}
