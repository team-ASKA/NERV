/** Emails and phone numbers, in the one form they are stored in. */

export function cleanEmail(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim().toLowerCase();
  return /^[^\s@,;<>"']{1,64}@[^\s@,;<>"']+\.[^\s@,;<>"'.]{2,}$/.test(v) && v.length <= 254 ? v : null;
}

/** +919876543210. Ten digits are taken to be an Indian mobile number. */
export function cleanPhone(raw: string | null | undefined): string | null {
  const v = (raw ?? '').replace(/[\s().-]/g, '');
  if (!v) return null;
  const digits = v.replace(/^\+|^00/, '');
  if (!/^\d+$/.test(digits)) return null;
  if (v.startsWith('+') || v.startsWith('00')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  const local = digits.replace(/^0/, '');
  if (/^[6-9]\d{9}$/.test(local)) return `+91${local}`;
  return /^91[6-9]\d{9}$/.test(digits) ? `+${digits}` : null;
}

/** What a person typed to sign in, as either kind. */
export function cleanLogin(raw: string): { email: string } | { phone: string } | null {
  if (raw.includes('@')) {
    const email = cleanEmail(raw);
    return email ? { email } : null;
  }
  const phone = cleanPhone(raw);
  return phone ? { phone } : null;
}

/** Enough to recognise, not enough to copy. */
export const maskEmail = (v: string): string => v.replace(/^(.).*(.)@/, '$1•••$2@').replace(/^(.)@/, '$1•••@');
export const maskPhone = (v: string): string => `${v.slice(0, 3)}•••••${v.slice(-3)}`;

/** One line of ordinary text: no control characters, tidy spaces. */
export const line = (v: string | null | undefined, max: number): string =>
  // eslint-disable-next-line no-control-regex
  (v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();

/** Several lines of ordinary text. */
export const block = (v: string | null | undefined, max: number): string =>
  // eslint-disable-next-line no-control-regex
  (v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, max).trim();
