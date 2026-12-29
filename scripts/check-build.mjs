/**
 * `npm run check:build`, after `npm run build`: nothing secret is in the public
 * files, and the pages stay small enough to open on a phone.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const problems = [];
if (!existsSync('dist/index.html')) {
  console.error('There is no build. Run: npm run build');
  process.exit(1);
}
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const all = files('dist');

// The names of our secrets, and their values when they are at hand.
const names = ['GEMINI_API_KEY', 'LLM_KEY', 'AWS_SECRET_ACCESS_KEY', 'DATABASE_URL', 'APP_SECRET', 'SMTP_URL', 'POSTGRES_PASSWORD'];
const env = Object.fromEntries(
  ['.env', '.env.production']
    .filter((f) => existsSync(f))
    .flatMap((f) => readFileSync(f, 'utf8').split(/\r?\n/))
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
);
for (const f of all) {
  if (/\.map$/.test(f)) problems.push(`${f}: source maps are not published`);
  if (!/\.(js|css|html|json|svg)$/.test(f)) continue;
  const text = readFileSync(f, 'utf8');
  for (const n of names) {
    if (text.includes(n)) problems.push(`${f} mentions ${n}`);
    if ((env[n]?.length ?? 0) > 11 && text.includes(env[n])) problems.push(`${f} contains the value of ${n}`);
  }
  if (/\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(text)) problems.push(`${f} contains something that looks like a key`);
}

const size = (f) => gzipSync(readFileSync(f)).length / 1024;
const html = readFileSync('dist/index.html', 'utf8');
const first = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => join('dist', m[1]));
const opening = first.reduce((n, f) => n + size(f), 0);
// Draws the interviewers' faces. It is asked for in an interview only, by devices that can draw them, and nothing waits for it.
const faces = (f) => /[\\/]stage-[\w-]+\.js$/.test(f);
const drawing = all.filter(faces).reduce((n, f) => n + size(f), 0);
if (drawing > 300) problems.push(`the code for the faces is ${Math.round(drawing)} kB, more than 300`);
const largest = all.filter((f) => f.endsWith('.js') && !faces(f)).map((f) => ({ f, kb: size(f) })).sort((a, b) => b.kb - a.kb)[0];
if (opening > 180) problems.push(`the first page needs ${Math.round(opening)} kB of code and styles, more than 180`);
if (largest && largest.kb > 120) problems.push(`${largest.f} is ${Math.round(largest.kb)} kB, more than 120`);

if (problems.length) {
  for (const p of problems) console.error(`FAIL: ${p}`);
  process.exit(1);
}
console.log(`Build checked: ${all.length} files, ${Math.round(opening)} kB to open the first page, largest script ${Math.round(largest?.kb ?? 0)} kB (gzip).`);
