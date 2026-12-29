/**
 * Passwords: Argon2id with a random salt. The cost is stored with each hash, so
 * it can be raised later and old hashes are replaced the next time their owner
 * signs in.
 */

import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { ApiError } from '../errors.js';

/** OWASP's first choice: 19 MB, two passes. An object so tests can use a quicker one. */
export const COST = { memory: 19_456, passes: 2, parallelism: 1 };
const KEY = 32;
/**
 * Each check keeps a processor core busy for about 40 milliseconds. One core
 * always stays free for the interviews that are going on.
 */
const MAX_AT_ONCE = Math.min(3, Math.max(1, availableParallelism() - 1));
/** Two whole classes signing in at the same second. More than that is not people. */
const MAX_WAITING = 200;

let running = 0;
const queue: Array<() => void> = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (queue.length >= MAX_WAITING) throw new ApiError('unavailable', 'Too many people are signing in right now. Try again in a few seconds.', { retryAfter: 5 });
  // A place that comes free is handed on, so that nobody who has just arrived takes it.
  if (running >= MAX_AT_ONCE) await new Promise<void>((r) => queue.push(r));
  else running += 1;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running -= 1;
  }
}

const derive = (password: string, salt: Buffer, c: typeof COST): Promise<Buffer> =>
  slot(
    () =>
      new Promise((resolve, reject) =>
        // NFKC, so the same password typed on two keyboards is the same password.
        argon2('argon2id', { ...c, message: password.normalize('NFKC'), nonce: salt, tagLength: KEY }, (err, key) => (err ? reject(err) : resolve(key))),
      ),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['argon2id', COST.memory, COST.passes, COST.parallelism, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<{ ok: boolean; stale: boolean }> {
  const [kind, memory, passes, parallelism, salt, hash] = stored.split('$');
  if (kind !== 'argon2id' || !salt || !hash) return { ok: false, stale: false };
  const cost = { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) };
  const want = Buffer.from(hash, 'base64url');
  const got = await derive(password, Buffer.from(salt, 'base64url'), cost);
  return {
    ok: got.length === want.length && timingSafeEqual(got, want),
    stale: cost.memory !== COST.memory || cost.passes !== COST.passes || cost.parallelism !== COST.parallelism,
  };
}

let decoy: Promise<string> | null = null;
/** Takes as long as a real check, so response time does not say whether an account exists. */
export async function pretendToVerify(password: string): Promise<void> {
  decoy ??= hashPassword(randomBytes(16).toString('hex'));
  await verifyPassword(password, await decoy);
}

const COMMON = new Set(
  `password passw0rd password1 password12 password123 password1234 p@ssword p@ssw0rd qwerty qwerty12 qwerty123 qwertyuiop
  asdfghjkl zxcvbnm 1q2w3e4r 1qaz2wsx abc12345 abcd1234 abcdefgh abcdefghij a1b2c3d4 iloveyou welcome welcome1 welcome123 admin123
  administrator letmein letmein1 monkey123 dragon123 sunshine princess football cricket cricket1 cricket123 india123 india1234
  bharat123 krishna krishna1 krishna123 ganesh123 ganesha1 jaishreeram jaimatadi omnamahshivay sairam123 radheradhe mummy123 papa1234
  mypassword changeme changeme1 changeme123 secret123 test1234 testtest student1 student123 teacher1 teacher123 school123 college1
  college123 merchant1 merchantnavy merchantnavy1 marine123 mariner1 sailor123 captain1 captain123 navy1234 imucet123 imucet2026 imucet2027
  samsung1 android1 google123 facebook1 whatsapp1 internet computer computer1 superman1 batman123 pokemon123 loveyou123`
    .split(/\s+/)
    .filter(Boolean),
);

/** Why a password will not do, or null when it is fine. */
export function passwordProblem(password: string, about: { name?: string | null; email?: string | null; phone?: string | null }, staff = false): string | null {
  const min = staff ? 10 : 8;
  const p = password.normalize('NFKC');
  if ([...p].length < min) return `Use at least ${min} characters.`;
  if (p.length > 200) return 'That is too long. Use at most 200 characters.';
  const low = p.toLowerCase();
  const bare = low.replace(/[^a-z0-9]/g, '');
  if (COMMON.has(low) || COMMON.has(bare)) return 'That password is one of the first anyone would guess. Choose another.';
  if (new Set(low).size < 4) return 'Use more than a few different characters.';
  const digits = '01234567890123456789';
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  if (digits.includes(low) || [...digits].reverse().join('').includes(low) || letters.includes(low)) return 'Do not use a simple sequence.';
  // What is left once their own details are taken out has to stand on its own.
  const personal = [
    ...(about.name ?? '').toLowerCase().split(/[^a-z0-9]+/),
    (about.email ?? '').split('@')[0]!.toLowerCase().replace(/[^a-z0-9]/g, ''),
    (about.phone ?? '').replace(/\D/g, '').slice(-10),
  ].filter((w) => w.length >= 3).sort((x, y) => y.length - x.length);
  let rest = bare;
  for (const w of personal) rest = rest.split(w).join('');
  if (rest.length < bare.length && rest.length < 5) return 'Do not build it from your name, email or phone number.';
  return null;
}
