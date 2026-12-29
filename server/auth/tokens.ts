/** Random secrets, their hashes, and encryption for the few that must be read back. */

import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const newToken = (): string => randomBytes(32).toString('base64url');
/** Tokens are long and random, so a fast hash is enough to make a stolen table useless. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Without 0, O, 1, I, L: people read these aloud. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const newCode = (length: number): string => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const cleanCode = (raw: string): string => raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
export const showCode = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1-');

const key = (secret: string, purpose: string) => Buffer.from(hkdfSync('sha256', secret, 'nerv', purpose, 32));

/** A value only this server can make, for one person: `id.signature`. */
export function markBrowser(secret: string, userId: string, id = randomBytes(12).toString('base64url')): string {
  return `${id}.${createHmac('sha256', key(secret, 'known browser')).update(`${userId}.${id}`).digest('base64url')}`;
}
/** The id inside, or null when it was not made for this person. */
export function readMark(secret: string, userId: string, mark: string): string | null {
  const id = /^([A-Za-z0-9_-]{16})\.[A-Za-z0-9_-]{43}$/.exec(mark)?.[1];
  if (!id) return null;
  return timingSafeEqual(Buffer.from(markBrowser(secret, userId, id)), Buffer.from(mark)) ? id : null;
}

export function seal(secret: string, purpose: string, text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(secret, purpose), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

export function unseal(secret: string, purpose: string, sealed: string): string | null {
  try {
    const raw = Buffer.from(sealed, 'base64url');
    const d = createDecipheriv('aes-256-gcm', key(secret, purpose), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
