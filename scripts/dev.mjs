/**
 * `npm run dev`: the page on http://localhost:5173 and the API behind it,
 * restarted when its code changes. Settings come from .env. Without
 * DATABASE_URL the database is a folder, .nerv-data/pg.
 */
import { spawn } from 'node:child_process';
import { existsSync, watch } from 'node:fs';

const env = { ...process.env };
const settings = existsSync('.env') ? ['--env-file=.env'] : [];
let api = null;
let stopping = false;
let again = null;

function startApi() {
  api = spawn(process.execPath, [...settings, '--import', 'tsx', 'server/index.ts'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'], env });
  api.on('exit', (code) => {
    api = null;
    if (stopping) return;
    if (again) {
      again = null;
      startApi();
    } else console.log(`The API stopped${code ? ` (${code})` : ''}. It starts again when its code changes.`);
  });
}
/** Asked rather than killed, so the database folder is closed properly. */
function endApi() {
  if (!api) return;
  const p = api;
  p.send('stop', () => undefined);
  setTimeout(() => p.exitCode === null && p.kill(), 5_000).unref();
}

startApi();
const page = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit', env });
page.on('exit', (code) => stop(code ?? 0));

let settle = null;
for (const dir of ['server', 'shared']) {
  watch(dir, { recursive: true }, (_event, file) => {
    if (!file || !/\.(ts|sql)$/.test(file) || /\.test\.ts$/.test(file)) return;
    clearTimeout(settle);
    settle = setTimeout(() => {
      console.log(`${dir}/${String(file).replace(/\\/g, '/')} changed. Restarting the API.`);
      if (api) {
        again = true;
        endApi();
      } else startApi();
    }, 250);
  });
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  endApi();
  page.kill();
  const wait = setInterval(() => {
    if (!api) process.exit(code);
  }, 50);
  setTimeout(() => {
    clearInterval(wait);
    process.exit(code);
  }, 6_000);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
