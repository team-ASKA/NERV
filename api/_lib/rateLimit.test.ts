import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check, LIMITS } from './rateLimit.js';

describe('rate limiting without Redis', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    delete process.env.REDIS_URL;
    delete process.env.RATE_LIMIT_FAIL_OPEN;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('enforces the per-minute budget in memory in production', async () => {
    process.env.VERCEL_ENV = 'production';
    const perMinute = LIMITS.interviewNext[0]!.limit;
    const uid = `mem-${Date.now()}`;
    for (let i = 0; i < perMinute; i++) {
      expect((await check('interviewNext', uid)).allowed).toBe(true);
    }
    const refused = await check('interviewNext', uid);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfter).toBeGreaterThan(0);
    // Budgets are per user.
    expect((await check('interviewNext', `${uid}-other`)).allowed).toBe(true);
  });

  it('allows everything outside production', async () => {
    delete process.env.VERCEL_ENV;
    process.env.NODE_ENV = 'test';
    const uid = `dev-${Date.now()}`;
    for (let i = 0; i < 50; i++) expect((await check('interviewNext', uid)).allowed).toBe(true);
  });
});
