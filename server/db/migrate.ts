/**
 * Applies server/db/migrations in order, each in its own transaction. Two
 * servers starting together take turns. A file that changed after it was
 * applied stops the start: the database no longer matches the code.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql, type Db } from './index.js';
import { Sql } from './sql.js';

const LOCK = 7_301_944;

/** Next to this file in development, next to the bundle in production. */
function folder(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const found = [join(here, 'migrations'), join(here, 'db', 'migrations')].find((d) => existsSync(d));
  if (!found) throw new Error('The migrations folder is missing.');
  return found;
}

/**
 * Splits a file into statements. Understands quotes, dollar quoting and
 * comments, which is all the migrations use.
 */
export function statements(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i, i + 2);
    const c = text[i]!;
    if (rest === '--') {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl + 1;
    } else if (rest === '/*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
    } else if (c === "'" || c === '"') {
      i += 1;
      while (i < text.length && (text[i] !== c || text[i + 1] === c)) i += text[i] === c ? 2 : 1;
      i += 1;
    } else if (c === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(text.slice(i, i + 40))?.[0];
      if (tag) {
        const end = text.indexOf(tag, i + tag.length);
        i = end < 0 ? text.length : end + tag.length;
      } else i += 1;
    } else if (c === ';') {
      out.push(text.slice(start, i));
      i += 1;
      start = i;
    } else i += 1;
  }
  out.push(text.slice(start));
  // Drop pieces that are only comments and space.
  return out.map((s) => s.trim()).filter((s) => s.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim());
}

const literal = (text: string) => new Sql([text], []);

export async function migrate(db: Db, dir = folder()): Promise<string[]> {
  await db.run(sql`create table if not exists schema_migrations (
    name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
  const files = readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  for (const name of files) {
    // Line endings must not count as a change.
    const text = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
    const checksum = createHash('sha256').update(text).digest('hex');
    await db.tx(async (t) => {
      if (t.kind === 'postgres') {
        // Changing a large table may take longer than a page is allowed to.
        await t.run(sql`set local statement_timeout = 0`);
        await t.one(sql`select pg_advisory_xact_lock(${LOCK})`);
      }
      const done = await t.one<{ checksum: string }>(sql`select checksum from schema_migrations where name = ${name}`);
      if (done) {
        if (done.checksum !== checksum) throw new Error(`Migration ${name} was changed after it was applied. Add a new file instead.`);
        return;
      }
      for (const s of statements(text)) await t.run(literal(s));
      await t.run(sql`insert into schema_migrations (name, checksum) values (${name}, ${checksum})`);
      applied.push(name);
    });
  }
  return applied;
}

/** Files not yet applied, for the health check. */
export async function pending(db: Db, dir = folder()): Promise<string[]> {
  const have = new Set((await db.many<{ name: string }>(sql`select name from schema_migrations`)).map((r) => r.name));
  return readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f) && !have.has(f)).sort();
}
