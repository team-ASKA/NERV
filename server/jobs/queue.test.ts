import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDb, sql, type Db } from '../db/index.js';
import { migrate } from '../db/migrate.js';
import { makeLog } from '../log.js';
import { Jobs, enqueue } from './queue.js';

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(ok()).toBe(true);
};

describe('background work', () => {
  let db: Db;
  let jobs: Jobs;
  const log = makeLog('silent');
  beforeAll(async () => {
    db = await openDb({});
    await migrate(db);
  }, 60_000);
  beforeEach(() => db.run(sql`delete from jobs`));
  afterAll(() => db.close());

  const state = (key: string) => db.one<{ status: string; attempt: number; max_attempts: number; wait: number }>(
    sql`select status, attempt, max_attempts, round(extract(epoch from available_at - now()))::int as wait from jobs where key = ${key}`);

  it('fills its places and no more, and lets urgent work past a full row of slow work', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    let now = 0;
    let most = 0;
    const done: string[] = [];
    jobs = new Jobs(db, log, 2)
      .on('report', async (j) => {
        most = Math.max(most, ++now);
        await held;
        now -= 1;
        done.push(j.key);
      })
      .on('clips', async (j) => void done.push(j.key), 'soon');
    for (const k of ['a', 'b', 'c', 'd', 'e']) await enqueue(db, 'report', k);
    jobs.kick();
    await until(() => now === 2);
    await enqueue(db, 'clips', 'urgent');
    jobs.kick();
    await until(() => done.includes('urgent'));
    expect(done).toEqual(['urgent']);
    expect(now).toBe(2);
    release();
    await until(() => done.length === 6);
    expect(most).toBe(2);
    await jobs.stop();
  });

  it('tries a report again after longer and longer waits, for hours', async () => {
    jobs = new Jobs(db, log, 1).on('report', async () => {
      throw new Error('the provider is down');
    });
    await enqueue(db, 'report', 'r');
    const waits: number[] = [];
    for (let i = 0; i < 10; i++) {
      await db.run(sql`update jobs set available_at = now()`);
      await jobs.drain();
      const s = (await state('r'))!;
      if (s.status === 'queued') waits.push(s.wait);
    }
    expect(waits).toEqual([15, 30, 60, 120, 240, 480, 960, 1920, 3840]);
    expect(await state('r')).toMatchObject({ status: 'failed', attempt: 10, max_attempts: 10 });
    await enqueue(db, 'report', 'r');
    expect((await state('r'))!.status).toBe('failed');
    await enqueue(db, 'report', 'r', {}, { again: true });
    expect(await state('r')).toMatchObject({ status: 'queued', attempt: 0 });
  });

  it('does not let reports sit out a long wait once one of them has worked', async () => {
    let down = true;
    const done: string[] = [];
    jobs = new Jobs(db, log, 1).on('report', async (j) => {
      if (down) throw new Error('the provider is down');
      done.push(j.key);
    });
    for (const k of ['a', 'b']) await enqueue(db, 'report', k);
    await jobs.drain();
    await db.run(sql`update jobs set attempt = 8, available_at = now() + interval '50 minutes', updated_at = now() - interval '14 minutes'`);
    down = false;
    expect(await jobs.drain()).toBe(0);
    await enqueue(db, 'report', 'new');
    await jobs.drain();
    expect(done.sort()).toEqual(['a', 'b', 'new']);
  });

  it('hands on what a stop cut off, at once and as if it had never been tried', async () => {
    let fail: (err: Error) => void = () => undefined;
    let asked = 0;
    jobs = new Jobs(db, log, 1).on('report', async (_job, stillMine) => {
      await new Promise((_, no) => (fail = no)).catch(async (err) => {
        asked += (await stillMine()) ? 10 : 1;
        throw err;
      });
    });
    await enqueue(db, 'report', 'slow');
    jobs.kick();
    await until(() => fail.length === 1);
    const from = Date.now();
    await jobs.stop(100);
    expect(Date.now() - from).toBeLessThan(1_000);
    expect(await state('slow')).toMatchObject({ status: 'queued', attempt: 0, wait: 0 });
    // The next process has it before this one notices that its connection is gone.
    let taken = false;
    const next = new Jobs(db, log, 1).on('report', async () => {
      taken = true;
      await until(() => asked > 0);
    });
    next.kick();
    await until(() => taken);
    fail(new Error('the connection was cut'));
    await until(() => asked > 0);
    await next.stop();
    expect(asked).toBe(1);
    expect(await state('slow')).toMatchObject({ status: 'done', attempt: 1 });
    expect(await db.many(sql`select place from server_errors where message like '%connection was cut%'`)).toEqual([]);
  });

  it('does not do a job twice because the database was away when it was done', async () => {
    let times = 0;
    const away = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    const shaky: Db = { ...db, run: (q) => (q.compile().text.includes("set status = 'done'") && ++misses < 3 ? Promise.reject(away) : db.run(q)) };
    let misses = 0;
    jobs = new Jobs(shaky, log, 1).on('report', async () => void (times += 1));
    await enqueue(db, 'report', 'once');
    await jobs.drain();
    expect(await state('once')).toMatchObject({ status: 'done', attempt: 1 });
    expect(times).toBe(1);
    expect(misses).toBe(3);
  });

  it('picks up work whose process died', async () => {
    const seen: number[] = [];
    jobs = new Jobs(db, log, 1).on('report', async (j) => void seen.push(j.attempt));
    await enqueue(db, 'report', 'lost');
    await db.run(sql`update jobs set status = 'running', attempt = 1, heartbeat_at = now() - interval '5 minutes'`);
    jobs.start(20);
    await until(() => seen.length === 1);
    expect(seen).toEqual([2]);
    await jobs.stop();
  });
});
