/**
 * `npm run check:api-runtime` — compile api/ + shared/ the way Vercel runs
 * them (unbundled Node ESM) and load the router with plain Node.
 *
 * Vite resolves extensionless imports, so a missing `.js` on a relative import
 * works locally and only fails on Vercel, as FUNCTION_INVOKE_FAILED on every
 * route. This catches that before a deploy.
 */
import { execSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.apibuild');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execSync(`npx tsc -p tsconfig.api.json --noEmit false --outDir "${out}"`, { cwd: root, stdio: 'inherit' });
writeFileSync(join(out, 'package.json'), '{"type":"module"}');

try {
  const { default: router } = await import(pathToFileURL(join(out, 'api', 'router.js')).href);
  const status = await new Promise((resolve) => {
    const res = {
      statusCode: 200,
      setHeader() {},
      status(c) {
        this.statusCode = c;
        return this;
      },
      json() {
        resolve(this.statusCode);
        return this;
      },
      end() {
        resolve(this.statusCode);
      },
      on() {},
    };
    router({ method: 'GET', url: '/api/capabilities', headers: {}, query: { __path: 'capabilities' } }, res);
  });
  if (status !== 200) throw new Error(`capabilities answered ${status}`);
  console.log('API runtime check passed: compiled router loads and serves /api/capabilities.');
} catch (err) {
  console.error('API runtime check FAILED:', err.message);
  process.exitCode = 1;
} finally {
  rmSync(out, { recursive: true, force: true });
}
