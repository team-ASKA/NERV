import { mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FolderInUse, again, and, isAway, json, openDb, sql, type Db } from './index.js';
import { migrate, pending, statements } from './migrate.js';

describe('sql', () => {
  it('binds values and splices pieces', () => {
    const q = sql`select * from t where a = ${1} ${sql`and b = ${'x'}`} and c = ${null}`.compile();
    expect(q).toEqual({ text: 'select * from t where a = $1 and b = $2 and c = $3', values: [1, 'x', null] });
    expect(and([]).compile().text).toBe('true');
    expect(and([sql`a = ${1}`, sql`b = ${2}`]).compile()).toEqual({ text: 'a = $1 and b = $2', values: [1, 2] });
  });
  it('refuses undefined, which would silently match nothing', () => {
    expect(() => sql`a = ${undefined}`.compile()).toThrow();
  });
  it('splits statements around quotes, comments and function bodies', () => {
    expect(statements(`-- a; b\nselect ';';\ncreate function f() as $$ begin; end $$;\n/* ; */ select 'it''s;' ;\n-- end`)).toHaveLength(3);
  });
});

describe('the database folder', () => {
  it('is open in one place at a time, and free again afterwards', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nerv-folder-'));
    try {
      const first = await openDb({ dir });
      await first.run(sql`create table t (a int)`);
      await expect(openDb({ dir, patience: 300 })).rejects.toThrow(FolderInUse);
      // Whoever is just closing it is waited for.
      const second = openDb({ dir, patience: 10_000 });
      await first.close();
      const db = await second;
      expect(await db.many(sql`select a from t`)).toEqual([]);
      await db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  }, 60_000);
});

describe('database', () => {
  let db: Db;
  beforeAll(async () => {
    db = await openDb({ url: process.env.TEST_DATABASE_URL });
    if (db.kind === 'postgres') await db.run(sql`drop schema public cascade`).then(() => db.run(sql`create schema public`));
    await migrate(db);
  }, 60_000);
  afterAll(() => db.close());

  it('applies every migration once', async () => {
    expect(await pending(db)).toEqual([]);
    expect(await migrate(db)).toEqual([]);
  });
  it('returns the same shapes from both databases', async () => {
    const r = await db.one<{ t: string; d: string; n: number; j: { a: number[] }; l: string[] }>(
      sql`select timestamptz '2026-12-28 05:30+05:30' as t, date '2026-12-28' as d, count(*) as n, ${json({ a: [1] })} as j, ${['a', 'b']}::text[] as l`,
    );
    expect(r).toEqual({ t: '2026-12-28T00:00:00.000Z', d: '2026-12-28', n: 1, j: { a: [1] }, l: ['a', 'b'] });
  });
  it('rolls back everything when a transaction fails', async () => {
    await expect(
      db.tx(async (t) => {
        await t.run(sql`insert into institutes (name) values (${'Half done'})`);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await db.many(sql`select 1 from institutes where name = ${'Half done'}`)).toHaveLength(0);
    expect(await db.run(sql`insert into institutes (name) values (${'One'}), (${'Two'})`)).toBe(2);
    expect(await db.run(sql`delete from institutes`)).toBe(2);
  });
  it.runIf(process.env.TEST_DATABASE_URL)('loses only the transaction when its connection is cut', async () => {
    const cut = (pid: number) => db.run(sql`select pg_terminate_backend(${pid})`);
    const pid = async (t: Db) => (await t.one<{ pid: number }>(sql`select pg_backend_pid() as pid`))!.pid;
    // While a question is being answered, and while nobody is asking anything.
    await expect(db.tx(async (t) => {
      const id = await pid(t);
      await Promise.all([t.run(sql`select pg_sleep(5)`), new Promise((r) => setTimeout(r, 50)).then(() => cut(id))]);
    })).rejects.toThrow();
    await expect(db.tx(async (t) => {
      await cut(await pid(t));
      await new Promise((r) => setTimeout(r, 50));
      await t.run(sql`select 1`);
    })).rejects.toThrow();
    expect(await Promise.all(Array.from({ length: 20 }, () => db.one(sql`select 1 as ok`)))).toEqual(Array(20).fill({ ok: 1 }));
  });
});

describe('work that may be done twice', () => {
  it('is repeated while the database is away, and only then', async () => {
    let tries = 0;
    const fail = (err: Error, times = Infinity) => async () => {
      if (++tries <= times) throw err;
      return tries;
    };
    expect(await again(fail(new Error('Connection terminated unexpectedly'), 2))).toBe(3);
    tries = 0;
    await expect(again(fail(Object.assign(new Error('taken'), { code: '23505' })))).rejects.toThrow('taken');
    expect(tries).toBe(1);
    tries = 0;
    await expect(again(fail(Object.assign(new Error('shutting down'), { code: '57P01' })), 350)).rejects.toThrow('shutting down');
    expect(tries).toBe(3);
  });
});

describe.runIf(process.env.TEST_DATABASE_URL)('a database that is away for a moment', () => {
  const real = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://localhost');
  const sockets = new Set<Socket>();
  const notes: string[] = [];
  let door: Server;
  let port = 0;
  let db: Db;
  let hurried: Db;
  const open = async () => {
    door = createServer((near) => {
      const far = connect(Number(real.port || 5432), real.hostname);
      for (const s of [near, far]) {
        sockets.add(s);
        s.on('error', () => undefined).on('close', () => {
          sockets.delete(s);
          near.destroy();
          far.destroy();
        });
      }
      near.pipe(far).pipe(near);
    });
    await new Promise<void>((r) => door.listen(port, '127.0.0.1', r));
    port = (door.address() as AddressInfo).port;
  };
  const shut = () => {
    door.close();
    for (const s of sockets) s.destroy();
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const visits = async () => (await db.many<{ who: string }>(sql`select who from visits order by who`)).map((v) => v.who);

  beforeAll(async () => {
    await open();
    const url = new URL(real);
    url.hostname = '127.0.0.1';
    url.port = String(port);
    db = await openDb({ url: url.href, note: (m) => notes.push(m) });
    hurried = await openDb({ url: url.href, patience: 1_000 });
    await db.run(sql`create table visits (who text)`);
  });
  afterAll(async () => {
    await db.run(sql`drop table visits`);
    await Promise.all([db.close(), hurried.close()]);
    shut();
  });

  it('is waited for', async () => {
    shut();
    const asked = Promise.all([
      db.one(sql`select 1 as ok`),
      db.run(sql`insert into visits values ('a')`),
      db.tx(async (t) => t.run(sql`insert into visits values ('b')`)),
    ]);
    await wait(300);
    await open();
    expect(await asked).toEqual([{ ok: 1 }, 1, 1]);
    expect(await visits()).toEqual(['a', 'b']);
    expect(notes.filter((n) => /^the database is/.test(n))).toEqual(['the database is away', 'the database is back']);
  });
  it('is asked again when it left in the middle of a question, but never told to do something twice', async () => {
    const answer = db.one(sql`select 7 as n from pg_sleep(0.4)`);
    const change = db.run(sql`insert into visits select 'c' from pg_sleep(0.4)`).catch((err: Error) => err);
    await wait(150);
    shut();
    await open();
    expect(await answer).toEqual({ n: 7 });
    expect(isAway(await change)).toBe(true);
    // Its answer was lost, not the work: Postgres had not noticed.
    await wait(400);
    expect(await visits()).toEqual(['a', 'b', 'c']);
  });
  it('is not waited for without end', async () => {
    shut();
    const from = Date.now();
    const err = await hurried.one(sql`select 1`).catch((e: Error) => e);
    expect(isAway(err)).toBe(true);
    expect(Date.now() - from).toBeLessThan(1_300);
    await open();
  });
});
