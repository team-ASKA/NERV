/** Starts the platform: settings, database, migrations, web server, background work. */

import { setDefaultResultOrder } from 'node:dns';
import { buildApp } from './app.js';
import { closeConnections } from './ai/http.js';
import { ConfigError, loadConfig, type Config } from './config.js';
import { FolderInUse, openDb, ping } from './db/index.js';
import { migrate } from './db/migrate.js';
import { schedule } from './jobs/index.js';
import { makeLog } from './log.js';
import { makeServices } from './services.js';

// Many servers have an IPv6 address that does not reach the internet. Tried first, it would cost a quarter of a
// second on every new connection to the voice and the model.
setDefaultResultOrder('ipv4first');

/** What whoever starts this can put right themselves is said in words. */
function explain(err: unknown): never {
  if (!(err instanceof ConfigError || err instanceof FolderInUse)) throw err;
  console.error(err.message);
  process.exit(1);
}
let cfg: Config;
try {
  cfg = loadConfig();
} catch (err) {
  explain(err);
}

const log = makeLog(cfg.logLevel);
const db = await openDb({ url: cfg.databaseUrl ?? undefined, ca: cfg.databaseCa ?? undefined, dir: `${cfg.dataDir}/pg`, poolSize: cfg.poolSize, note: (m, d) => log.warn(d, m) }).catch(explain);
await databaseUp();
const applied = await migrate(db);
if (applied.length) log.info({ applied }, 'database updated');

const s = makeServices(cfg, db, log);
await s.usage.recall();
const added = (await s.content.seed()) + (await s.cet.seed());
if (added) log.info({ added }, 'starter questions added as drafts');

const app = cfg.role === 'jobs' ? null : await buildApp(s);
let stopTimers: () => void = () => undefined;
if (cfg.role !== 'web') {
  s.jobs.start();
  stopTimers = schedule(s);
}
if (app) {
  await app.listen({ host: cfg.host, port: cfg.port });
  void s.speech.warm();
}
log.info({ role: cfg.role, port: cfg.role === 'jobs' ? undefined : cfg.port, site: cfg.publicUrl, database: db.kind, node: process.version }, 'started');
if (!cfg.production && !(await hasAdmin())) log.info('No administrator yet. To make one, stop this with Ctrl+C and run: npm run admin -- you@example.com "Your name"');

/** After a reboot everything starts at once, and the database takes longer than we do. */
async function databaseUp(): Promise<void> {
  for (const end = Date.now() + 90_000; ; ) {
    try {
      return await ping(db);
    } catch (err) {
      if (Date.now() > end) throw err;
      log.warn({ err }, 'waiting for the database');
      await new Promise((r) => setTimeout(r, 1_000));
    }
  }
}

async function hasAdmin(): Promise<boolean> {
  const { sql } = await import('./db/index.js');
  return (await db.one(sql`select 1 as ok from users where platform_role = 'admin' limit 1`)) !== null;
}

let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, 'stopping');
  // Whatever hangs, the process still ends.
  setTimeout(() => process.exit(1), 28_000).unref();
  stopTimers();
  const tidy = (work?: Promise<void>) => work?.catch((err: Error) => log.warn({ err }, 'not everything could be put away'));
  await Promise.all([tidy(app?.close()), tidy(s.jobs.stop())]);
  await tidy(s.usage.flush());
  s.speech.close();
  await tidy(closeConnections());
  await tidy(db.close());
  process.exit(0);
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
// Windows has no polite signal, so scripts/dev.mjs asks this way.
process.on('message', (m) => m === 'stop' && void stop('message'));
process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled rejection'));
process.on('uncaughtException', (err) => {
  log.fatal({ err }, 'uncaught exception');
  void stop('uncaughtException');
});
