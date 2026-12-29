/**
 * `npm run build`: the site into dist/ and the server into server-dist/.
 *
 * The server is bundled whole, so production needs Node and these two folders
 * and nothing from node_modules. Files of the site are compressed here, once,
 * as hard as possible, instead of on every request.
 */
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { build as bundle } from 'esbuild';
import { build as site } from 'vite';

await site({ logLevel: 'warn' });
// The licence of the face reader asks for its notices to come along. public/licences.txt points to this file.
const mediapipe = 'node_modules/@mediapipe/tasks-vision';
writeFileSync('dist/licences-mediapipe.txt', ['LICENSE', 'NOTICE'].map((f) => readFileSync(join(mediapipe, f), 'utf8')).join('\n\n'));

rmSync('server-dist', { recursive: true, force: true });
await bundle({
  entryPoints: { index: 'server/index.ts', cli: 'server/cli.ts' },
  outdir: 'server-dist',
  bundle: true,
  splitting: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // The database for development. Production always has a real one.
  external: ['@electric-sql/pglite', 'pg-native'],
  // Some bundled packages still call require().
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});
cpSync('server/db/migrations', 'server-dist/migrations', { recursive: true });
writeFileSync('server-dist/package.json', '{"type":"module"}\n');

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
let before = 0;
let after = 0;
for (const f of files('dist')) {
  if (!/\.(js|css|html|svg|json|txt|webmanifest|bin|wasm)$/.test(f) || statSync(f).size < 1024) continue;
  const raw = readFileSync(f);
  const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  if (br.length > raw.length * 0.95) continue;
  writeFileSync(`${f}.br`, br);
  writeFileSync(`${f}.gz`, gzipSync(raw, { level: 9 }));
  before += raw.length;
  after += br.length;
}
if (!existsSync('dist/index.html')) throw new Error('The site was not built.');
const kb = (n) => `${Math.round(n / 1024)} kB`;
console.log(`Site: dist/ (${kb(before)} of code and styles, ${kb(after)} sent). Server: server-dist/ (${kb(files('server-dist').filter((f) => f.endsWith('.js')).reduce((n, f) => n + statSync(f).size, 0))}).`);
