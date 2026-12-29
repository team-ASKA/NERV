import { describe, expect, it } from 'vitest';
import { COST, hashPassword, passwordProblem, verifyPassword } from './passwords.js';
import { cleanCode, newCode, seal, showCode, unseal } from './tokens.js';
import { codeAt, matchTotp, newTotpSecret, currentStep } from './totp.js';
import { cleanEmail, cleanLogin, cleanPhone, line, maskEmail } from '../lib/contact.js';
import { Limiter } from '../lib/limits.js';

describe('passwords', () => {
  it('verifies the right one only, with a different hash each time', async () => {
    const [a, b] = await Promise.all([hashPassword('tidal-lamp-42'), hashPassword('tidal-lamp-42')]);
    expect(a).not.toBe(b);
    expect(await verifyPassword('tidal-lamp-42', a)).toEqual({ ok: true, stale: false });
    expect((await verifyPassword('tidal-lamp-43', a)).ok).toBe(false);
    expect((await verifyPassword('x', 'nonsense')).ok).toBe(false);
    expect(a).toMatch(/^argon2id\$19456\$2\$1\$[\w-]{22}\$[\w-]{43}$/);
  });
  it('still knows a hash that was made with another cost, and says it is due', async () => {
    const now = { ...COST };
    Object.assign(COST, { memory: 256, passes: 1 });
    const old = await hashPassword('tidal-lamp-42');
    Object.assign(COST, now);
    expect(await verifyPassword('tidal-lamp-42', old)).toEqual({ ok: true, stale: true });
    // The same letters typed on another keyboard.
    expect((await verifyPassword('caf\u00e9 at the pier', await hashPassword('cafe\u0301 at the pier'))).ok).toBe(true);
  });
  it('agrees with the published example', async () => {
    // RFC 9106, section 5.3.
    const { argon2Sync } = await import('node:crypto');
    const key = argon2Sync('argon2id', {
      message: Buffer.alloc(32, 1), nonce: Buffer.alloc(16, 2), secret: Buffer.alloc(8, 3), associatedData: Buffer.alloc(12, 4),
      memory: 32, passes: 3, parallelism: 4, tagLength: 32,
    });
    expect(key.toString('hex')).toBe('0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');
  });
  it('refuses passwords anyone would guess', () => {
    const about = { name: 'Rahul Sharma', email: 'rahul.s@example.com', phone: '+919876543210' };
    for (const p of ['short', 'password123', 'Password123', '12345678', '87654321', 'aaaaaaaa', 'rahul123', 'sharma@12', '9876543210', 'abcdefgh', 'merchantnavy'])
      expect(passwordProblem(p, about), p).not.toBeNull();
    for (const p of ['tidal-lamp-42', 'my cabin has 3 doors', 'xK8!qpWz']) expect(passwordProblem(p, about), p).toBeNull();
    expect(passwordProblem('xK8!qpWz', about, true)).toMatch(/10/);
  });
});

describe('codes and secrets', () => {
  it('reads codes however they are typed', () => {
    const c = newCode(12);
    expect(cleanCode(` ${showCode(c).toLowerCase()} `)).toBe(c);
    expect(c).toMatch(/^[2-9A-HJKMNP-Z]{12}$/);
  });
  it('decrypts only with the same key and purpose', () => {
    const s = seal('k'.repeat(32), 'totp', 'hello');
    expect(unseal('k'.repeat(32), 'totp', s)).toBe('hello');
    expect(unseal('j'.repeat(32), 'totp', s)).toBeNull();
    expect(unseal('k'.repeat(32), 'other', s)).toBeNull();
  });
  it('matches the published one-time code examples', () => {
    // RFC 6238 appendix B, last six digits, secret "12345678901234567890".
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(codeAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(codeAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    const mine = newTotpSecret();
    expect(matchTotp(mine, codeAt(mine, currentStep() - 1))).toBe(currentStep() - 1);
    expect(matchTotp(mine, codeAt(mine, currentStep() - 5))).toBeNull();
  });
});

describe('contact details', () => {
  it('stores Indian numbers one way', () => {
    for (const p of ['98765 43210', '+91 98765-43210', '09876543210', '919876543210', '0091 9876543210']) expect(cleanPhone(p), p).toBe('+919876543210');
    for (const p of ['12345', '1234567890', 'abc', '']) expect(cleanPhone(p), p).toBeNull();
    expect(cleanPhone('+44 7700 900123')).toBe('+447700900123');
  });
  it('tells emails from phones', () => {
    expect(cleanLogin(' A.B@Example.com ')).toEqual({ email: 'a.b@example.com' });
    expect(cleanLogin('9876543210')).toEqual({ phone: '+919876543210' });
    expect(cleanLogin('nobody')).toBeNull();
    expect(cleanEmail('a@b')).toBeNull();
    expect(maskEmail('rahul@example.com')).toBe('r•••l@example.com');
    expect(line(' a\u0000\n b\u202e ', 10)).toBe('a b');
  });
});

describe('limits', () => {
  it('counts per window and recovers', () => {
    let now = 0;
    const l = new Limiter(() => now);
    const w = [{ max: 2, per: 60 }];
    expect([l.hit('a', w), l.hit('a', w), l.hit('b', w)]).toEqual([0, 0, 0]);
    expect(l.hit('a', w)).toBe(60);
    now = 60_001;
    expect(l.hit('a', w)).toBe(0);
  });
});
