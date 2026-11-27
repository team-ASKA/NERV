/**
 * Local accounts — used when no Firebase project is configured.
 *
 * A single-machine sign-in for demos and development: the account is named by
 * its email, its uid is a stable hash of that email, and the API (also running
 * locally) accepts the resulting `local.` token only outside production. The
 * password is not checked; there is no server-side user table to check it
 * against. With Firebase configured, none of this is used.
 */

import { isFirebaseConfigured } from './firebase';
import { demoAllowed } from './config';

const STORAGE_KEY = 'nerv:localUser';

export interface LocalUser {
  uid: string;
  email: string;
  displayName: string | null;
  /** Mirrors firebase.User so existing callers keep working. */
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export function localAuthEnabled(): boolean {
  return !isFirebaseConfigured() && !demoAllowed();
}

function b64url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function uidFor(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `local_${hex.slice(0, 28)}`;
}

function hydrate(raw: { uid: string; email: string; displayName: string | null }): LocalUser {
  const token = `local.${b64url(JSON.stringify({ uid: raw.uid, email: raw.email }))}`;
  return { ...raw, getIdToken: async () => token };
}

export function readLocalUser(): LocalUser | null {
  if (!localAuthEnabled()) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: unknown; email?: unknown; displayName?: unknown };
    if (typeof parsed.uid !== 'string' || typeof parsed.email !== 'string') return null;
    return hydrate({
      uid: parsed.uid,
      email: parsed.email,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : null,
    });
  } catch {
    return null;
  }
}

export async function signInLocal(email: string, displayName?: string): Promise<LocalUser> {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('Enter a valid email address.');
  const uid = await uidFor(clean);
  const record = { uid, email: clean, displayName: displayName?.trim() || null };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    /* private mode: the session lasts for this tab only */
  }
  return hydrate(record);
}

export function signOutLocal(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** The bearer token for /api calls, from whichever auth mode is active. */
export async function currentAuthToken(forceRefresh = false): Promise<string | null> {
  const local = readLocalUser();
  if (local) return local.getIdToken();
  const { auth } = await import('./firebase');
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}
