/**
 * This browser's identity for institute accounts.
 *
 * A private key is made once and kept in IndexedDB as a key the browser itself
 * refuses to export, so it cannot be copied to another machine. Signing a
 * one-time value with it proves, every half an hour, that this is still the
 * same browser. The proof belongs to the signed-in session on the server.
 */

import { api } from './client';

export type DeviceState = 'active' | 'pending' | 'revoked' | 'not_needed';

const DB = 'nerv-device';
const STORE = 'keys';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('storage is blocked'));
  });
}

async function keyPair(userId: string): Promise<CryptoKeyPair> {
  const db = await open();
  try {
    const read = () =>
      new Promise<CryptoKeyPair | undefined>((resolve, reject) => {
        const r = db.transaction(STORE).objectStore(STORE).get(userId);
        r.onsuccess = () => resolve(r.result as CryptoKeyPair | undefined);
        r.onerror = () => reject(r.error);
      });
    const existing = await read();
    if (existing) return existing;
    const made = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])) as CryptoKeyPair;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      // `add`, not `put`: if another tab made one first, keep that one.
      const req = tx.objectStore(STORE).add(made, userId);
      req.onerror = (e) => e.preventDefault();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    // Asks the browser to keep it even when the phone is full. Firefox would put the question to the person.
    if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => undefined);
    return (await read()) ?? made;
  } finally {
    db.close();
  }
}

/** "Chrome on Android": enough for a teacher to recognise, no more. */
function describe(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  const system = /Android/.test(ua) ? 'Android' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'a computer';
  const model = /Android[^;]*;\s*([^;)]+)/.exec(ua)?.[1]?.trim();
  return `${browser} on ${system}${model && model !== 'K' ? ` (${model})` : ''}`;
}

const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let owner: string | null = null;
let running: Promise<DeviceState> | null = null;
let renewal: ReturnType<typeof setTimeout> | null = null;

/** Renewed this long before the proof runs out. */
const EARLY_MS = 6 * 60_000;

/** Whose device this is, or null when nobody is signed in or none is needed. `seconds` is how long the last proof still counts. */
export function setDeviceOwner(userId: string | null, seconds = 0): void {
  if (userId !== owner) {
    owner = userId;
    running = null;
    if (renewal) clearTimeout(renewal);
    renewal = null;
  }
  if (userId && seconds && !renewal) renew(userId, Math.max(0, seconds * 1000 - EARLY_MS));
}

export function connectDevice(): Promise<DeviceState> {
  if (!owner) return Promise.resolve('not_needed');
  const user = owner;
  return (running ??= prove(user).finally(() => {
    running = null;
  }));
}

async function prove(user: string): Promise<DeviceState> {
  let keys: CryptoKeyPair;
  try {
    keys = await keyPair(user);
  } catch {
    throw new Error('This browser does not let NERV remember it. Open NERV in a normal window, not a private one.');
  }
  const { challenge } = await api.post<{ challenge: string }>('/devices/challenge');
  const signature = b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(challenge)));
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', keys.publicKey);
  const r = await api.post<{ status: DeviceState; renewInSeconds?: number }>('/devices/connect', { challenge, signature, publicKey: { kty, crv, x, y }, label: describe() });
  // Signed out, or switched account, while this was running.
  if (owner !== user) return 'not_needed';
  if (r.renewInSeconds) renew(user, r.renewInSeconds * 1000);
  return r.status;
}

/** Renewed in the background, so an interview is never stopped by it. */
function renew(user: string, ms: number): void {
  if (renewal) clearTimeout(renewal);
  renewal = setTimeout(() => {
    if (owner === user) connectDevice().catch(() => owner === user && renew(user, 30_000));
  }, ms);
}
