/**
 * Keeps a second process out of the database folder. PGlite does not: two of them would write over each other, and
 * the folder would be destroyed. The lock is a local socket, so the system takes it away with its process, however
 * that ended.
 */

import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const WINDOWS = process.platform === 'win32';

export class FolderInUse extends Error {
  constructor(dir: string) {
    super(`The database in ${dir} is open in another window, most likely by the site itself (npm run dev). Stop that one with Ctrl+C, then try again.`);
  }
}

/** Waits a little for a process that is just ending. Returns what lets go of the folder. */
export async function holdFolder(dir: string, patience = 4_000): Promise<() => Promise<void>> {
  const path = WINDOWS ? resolve(dir).toLowerCase() : resolve(dir);
  const name = `nerv-${createHash('sha256').update(path).digest('hex').slice(0, 16)}`;
  const at = WINDOWS ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`);
  for (const until = Date.now() + patience; ; ) {
    const lock = createServer((c) => c.destroy());
    const err = await new Promise<NodeJS.ErrnoException | null>((done) => lock.once('error', done).listen(at, () => done(null)));
    if (!err) {
      lock.unref();
      return () => new Promise((done) => lock.close(() => done()));
    }
    if (err.code !== 'EADDRINUSE') throw err;
    // Outside Windows a socket is a file, and it stays behind when its process was killed.
    if (!WINDOWS && !(await answers(at))) rmSync(at, { force: true });
    else if (Date.now() > until) throw new FolderInUse(dir);
    else await new Promise((r) => setTimeout(r, 200));
  }
}

const answers = (at: string) => new Promise<boolean>((done) => {
  const c = connect(at, () => (c.destroy(), done(true)));
  c.once('error', () => done(false));
});
