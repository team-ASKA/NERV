/**
 * The database. Postgres through a pool when DATABASE_URL is set; otherwise
 * PGlite, which is Postgres itself compiled to run inside this process, so
 * development and tests run the same SQL as production.
 *
 * Dates: timestamps come back as ISO strings and dates as YYYY-MM-DD, the same
 * from both.
 */

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { holdFolder } from './folder.js';
import { Sql, sql } from './sql.js';

export { FolderInUse } from './folder.js';
export { and, join, json, sql } from './sql.js';

export interface Db {
  /** Every row. */
  many<R = Record<string, unknown>>(q: Sql): Promise<R[]>;
  /** The first row, or null. */
  one<R = Record<string, unknown>>(q: Sql): Promise<R | null>;
  /** How many rows were changed. */
  run(q: Sql): Promise<number>;
  /** All or nothing. Use only the database passed in. */
  tx<T>(work: (t: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly kind: 'postgres' | 'pglite';
}

/** Postgres error codes the application acts on. */
export const isUniqueViolation = (err: unknown): boolean => (err as { code?: string } | null)?.code === '23505';
/** A value no column can hold, whoever sent it: a zero byte, a number or a date out of range. */
export const isUnstorable = (err: unknown): boolean => ['22021', '22P05', '22P02', '22003', '22007', '22008'].includes((err as { code?: string } | null)?.code ?? '');

const NETWORK = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH']);
/** The database is gone for a moment: it restarts, another one takes over, or the connection was cut. */
export function isAway(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return NETWORK.has(e?.code ?? '') || /^(08|57P0[1-3])/.test(e?.code ?? '') || /^(Connection terminated|Client has encountered a connection error)/.test(e?.message ?? '');
}
/** It is there, but every connection was taken for longer than anyone wants to wait. */
export const isFull = (err: unknown): boolean => (err as { code?: string } | null)?.code === '53300' || /^timeout exceeded when trying to connect/.test((err as Error | null)?.message ?? '');

/** Does it again after the database was away. Only for work that may be done twice: its answer can be lost after it was done. */
export async function again<T>(work: (until: number) => Promise<T>, patience = 30_000): Promise<T> {
  const until = Date.now() + patience;
  for (let wait = 100; ; wait = Math.min(1_000, wait * 2)) {
    try {
      return await work(until);
    } catch (err) {
      if (!isAway(err) || Date.now() + wait > until) throw err;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

const iso = (v: string) => new Date(v).toISOString();
const TIMESTAMPTZ = 1184;
const TIMESTAMP = 1114;
const DATE = 1082;
const BIGINT = 20;
const NUMERIC = 1700;

const SLOW_MS = 400;
type Note = (message: string, detail: Record<string, unknown>) => void;

interface Runner {
  (text: string, values: unknown[]): Promise<{ rows: unknown[]; count: number }>;
}

function methods(run: Runner, note: Note | undefined): Pick<Db, 'many' | 'one' | 'run'> {
  const go = async (q: Sql) => {
    const { text, values } = q.compile();
    const started = performance.now();
    try {
      return await run(text, values);
    } finally {
      const ms = performance.now() - started;
      // The text only. Values can be personal.
      if (note && ms > SLOW_MS) note('slow query', { ms: Math.round(ms), text: text.replace(/\s+/g, ' ').slice(0, 300) });
    }
  };
  return {
    many: async <R>(q: Sql) => (await go(q)).rows as R[],
    one: async <R>(q: Sql) => ((await go(q)).rows[0] as R | undefined) ?? null,
    run: async (q: Sql) => (await go(q)).count,
  };
}

export interface OpenOptions {
  url?: string;
  /** Trust only this certificate, and the server only under its own name. */
  ca?: string;
  /** Folder for the in-process database. Omit for one that lives in memory. */
  dir?: string;
  poolSize?: number;
  /** Milliseconds to wait for a database that is away before anything is refused. A page gives up after 15 seconds. */
  patience?: number;
  note?: Note;
}

export async function openDb(o: OpenOptions): Promise<Db> {
  return o.url ? openPostgres(o.url, o) : openLite(o);
}

function withoutSsl(url: string): string {
  const u = new URL(url);
  for (const name of [...u.searchParams.keys()]) if (name.startsWith('ssl')) u.searchParams.delete(name);
  return u.href;
}

async function openPostgres(url: string, o: OpenOptions): Promise<Db> {
  const { default: pg } = await import('pg');
  const types = new pg.TypeOverrides();
  types.setTypeParser(TIMESTAMPTZ, iso);
  types.setTypeParser(TIMESTAMP, iso);
  types.setTypeParser(DATE, (v: string) => v);
  types.setTypeParser(BIGINT, Number);
  types.setTypeParser(NUMERIC, Number);
  const pool: Pool = new pg.Pool({
    // What the address says about certificates would win over ours.
    connectionString: o.ca ? withoutSsl(url) : url,
    ...(o.ca && { ssl: { ca: o.ca } }),
    max: o.poolSize ?? 12,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // A stuck query must not hold a connection for ever.
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 20_000,
    application_name: 'nerv',
    types,
  });
  // A dropped idle connection is replaced on the next query; it must not stop the process.
  pool.on('error', (err) => o.note?.('database connection lost', { message: err.message }));

  const patience = o.patience ?? 10_000;
  let away = 0;
  /** Nothing has been asked yet, so waiting for a database that restarts is safe, whatever the work is. */
  const connect = (until: number): Promise<PoolClient> =>
    again(async () => {
      try {
        const client = await pool.connect();
        if (away) o.note?.('the database is back', { ms: Date.now() - away });
        away = 0;
        return client;
      } catch (err) {
        if (isAway(err) && !away) {
          away = Date.now();
          o.note?.('the database is away', { message: (err as Error).message });
        }
        throw err;
      }
    }, until - Date.now());

  /** Lends a connection for some work. One that turns out to be broken is not used again. */
  const lend = async <T>(work: (client: PoolClient, lost: (err: Error) => void) => Promise<T>, until = Date.now() + patience): Promise<T> => {
    const client = await connect(until);
    let broken: Error | undefined;
    const lost = (err: Error) => {
      broken ??= err;
    };
    // The pool listens only to connections that are idle. Unheard, one that is lost in here would stop the process.
    client.on('error', lost);
    try {
      return await work(client, lost);
    } catch (err) {
      if (isAway(err)) lost(err as Error);
      throw err;
    } finally {
      if (broken) o.note?.('database connection lost', { message: broken.message });
      client.release(broken);
      client.off('error', lost);
    }
  };

  const over = (client: PoolClient): Runner => async (text, values) => {
    const r = await client.query(text, values);
    return { rows: r.rows, count: r.rowCount ?? 0 };
  };
  /** One statement on its own. Reading may be repeated. */
  const single: Runner = (text, values) => {
    const run = (until?: number) => lend((client) => over(client)(text, values), until);
    return /^\s*select\b/i.test(text) ? again(run, patience) : run();
  };
  const inside = (client: PoolClient): Db => {
    const self: Db = {
      kind: 'postgres',
      ...methods(over(client), o.note),
      // Already inside one: join it.
      tx: (work) => work(self),
      close: async () => undefined,
    };
    return self;
  };
  return {
    kind: 'postgres',
    ...methods(single, o.note),
    tx: (work) =>
      lend(async (client, lost) => {
        try {
          await client.query('begin');
          const result = await work(inside(client));
          await client.query('commit');
          return result;
        } catch (err) {
          // A connection that cannot even do this is of no use to anyone.
          await client.query('rollback').catch(lost);
          throw err;
        }
      }),
    close: () => pool.end(),
  };
}

async function openLite(o: OpenOptions): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (o.dir) mkdirSync(dirname(o.dir), { recursive: true });
  const letGo = o.dir ? await holdFolder(o.dir, o.patience) : null;
  const lite = await PGlite.create({
    ...(o.dir ? { dataDir: o.dir } : {}),
    parsers: { [TIMESTAMPTZ]: iso, [TIMESTAMP]: iso, [DATE]: (v: string) => v, [BIGINT]: Number, [NUMERIC]: Number },
  });
  type Q = Pick<typeof lite, 'query'>;
  const over = (q: Q): Runner => async (text, values) => {
    const r = await q.query(text, values as never[]);
    return { rows: r.rows, count: r.affectedRows || r.rows.length };
  };
  const inside = (q: Q): Db => {
    const self: Db = { kind: 'pglite', ...methods(over(q), undefined), tx: (work) => work(self), close: async () => undefined };
    return self;
  };
  return {
    kind: 'pglite',
    ...methods(over(lite), o.note),
    tx: (work) => lite.transaction((t) => work(inside(t as unknown as Q))) as Promise<never>,
    close: async () => {
      await lite.close();
      await letGo?.();
    },
  };
}

export const ping = async (db: Db): Promise<void> => {
  await db.one(sql`select 1 as ok`);
};
