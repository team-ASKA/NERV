/**
 * Local data backend — a small, file-backed stand-in for the Supabase client.
 *
 * Used when the deployment has no Supabase project (or DATA_BACKEND=local), so
 * the whole product — resumes, sessions, turns, reports, history — runs on one
 * machine with nothing but a model key. It implements exactly the subset of the
 * PostgREST query builder, RPCs and Storage API the handlers in `api/` use, and
 * persists to `.nerv-data/` in the project root.
 *
 * It is a development / single-machine backend: one process, synchronous file
 * writes, no RLS. Production keeps using Supabase.
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
interface Result<T = unknown> {
  data: T;
  error: { message: string; code?: string } | null;
  count?: number | null;
}

const DATA_DIR = process.env.NERV_DATA_DIR || join(process.cwd(), '.nerv-data');
const DB_FILE = join(DATA_DIR, 'db.json');
const STORAGE_DIR = join(DATA_DIR, 'storage');

let tables: Tables | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function load(): Tables {
  if (tables) return tables;
  try {
    tables = existsSync(DB_FILE) ? (JSON.parse(readFileSync(DB_FILE, 'utf8')) as Tables) : {};
  } catch {
    tables = {};
  }
  return tables;
}

function flushNow(): void {
  if (!tables) return;
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(tables));
  renameSync(tmp, DB_FILE);
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      flushNow();
    } catch (err) {
      console.error('[localDb] flush failed:', (err as Error).message);
    }
  }, 50);
}

function table(name: string): Row[] {
  const t = load();
  if (!t[name]) t[name] = [];
  return t[name]!;
}

const clone = <T,>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
const now = () => new Date().toISOString();

/** Columns that get a default value on insert, per table. */
function withDefaults(name: string, row: Row): Row {
  const out: Row = { ...row };
  if (out.id === undefined) out.id = randomUUID();
  if (out.created_at === undefined) out.created_at = now();
  if (out.updated_at === undefined) out.updated_at = out.created_at;
  if (name === 'resumes' && out.version === undefined) out.version = 1;
  if (name === 'interview_sessions' && out.revision === undefined) out.revision = 0;
  if (name === 'resume_jobs' && out.attempts === undefined) out.attempts = 0;
  if (name === 'report_jobs' && out.attempt === undefined) out.attempt = 1;
  return out;
}

type Filter = (row: Row) => boolean;

function cmp(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return String(a) < String(b) ? -1 : 1;
}

type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private orders: Array<{ col: string; asc: boolean }> = [];
  private limitN: number | null = null;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private op: Op = 'select';
  private payload: Row | Row[] | null = null;
  private onConflict: string | null = null;
  private returning = false;

  constructor(private readonly name: string) {}

  select(_cols?: string, _opts?: unknown): this {
    if (this.op !== 'select') this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]): this {
    this.op = 'insert';
    this.payload = rows;
    return this;
  }
  update(patch: Row): this {
    this.op = 'update';
    this.payload = patch;
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }): this {
    this.op = 'upsert';
    this.payload = rows;
    this.onConflict = opts?.onConflict ?? 'id';
    return this;
  }
  delete(): this {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: unknown): this {
    this.filters.push((r) => r[col] === val);
    return this;
  }
  neq(col: string, val: unknown): this {
    this.filters.push((r) => r[col] !== val);
    return this;
  }
  in(col: string, vals: unknown[]): this {
    this.filters.push((r) => vals.includes(r[col]));
    return this;
  }
  is(col: string, val: unknown): this {
    this.filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
    return this;
  }
  lt(col: string, val: unknown): this {
    this.filters.push((r) => cmp(r[col], val) < 0);
    return this;
  }
  lte(col: string, val: unknown): this {
    this.filters.push((r) => cmp(r[col], val) <= 0);
    return this;
  }
  gt(col: string, val: unknown): this {
    this.filters.push((r) => cmp(r[col], val) > 0);
    return this;
  }
  gte(col: string, val: unknown): this {
    this.filters.push((r) => cmp(r[col], val) >= 0);
    return this;
  }
  filter(col: string, op: string, val: unknown): this {
    if (op === 'eq') return this.eq(col, val);
    if (op === 'lt') return this.lt(col, val);
    if (op === 'gt') return this.gt(col, val);
    if (op === 'is') return this.is(col, val);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }): this {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
    return this;
  }
  range(from: number, to: number): this {
    this.limitN = to - from + 1;
    return this;
  }
  single(): this {
    this.mode = 'single';
    return this;
  }
  maybeSingle(): this {
    this.mode = 'maybe';
    return this;
  }

  private matching(): Row[] {
    return table(this.name).filter((r) => this.filters.every((f) => f(r)));
  }

  private shape(rows: Row[]): Result {
    let out = rows;
    for (const o of [...this.orders].reverse()) {
      out = [...out].sort((a, b) => (o.asc ? cmp(a[o.col], b[o.col]) : cmp(b[o.col], a[o.col])));
    }
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    out = clone(out);
    if (this.mode === 'single') {
      if (out.length !== 1) return { data: null, error: { message: `Expected 1 row, got ${out.length}`, code: 'PGRST116' } };
      return { data: out[0], error: null };
    }
    if (this.mode === 'maybe') {
      if (out.length > 1) return { data: null, error: { message: 'Multiple rows returned', code: 'PGRST116' } };
      return { data: out[0] ?? null, error: null };
    }
    return { data: out, error: null, count: out.length };
  }

  private run(): Result {
    const rows = table(this.name);
    switch (this.op) {
      case 'select':
        return this.shape(this.matching());
      case 'insert': {
        const list = (Array.isArray(this.payload) ? this.payload : [this.payload!]).map((r) => withDefaults(this.name, r));
        rows.push(...list);
        scheduleFlush();
        return this.returning || this.mode !== 'many' ? this.shape(list) : { data: null, error: null };
      }
      case 'update': {
        const hit = this.matching();
        for (const r of hit) Object.assign(r, this.payload, { updated_at: (this.payload as Row).updated_at ?? now() });
        scheduleFlush();
        return this.returning || this.mode !== 'many' ? this.shape(hit) : { data: null, error: null };
      }
      case 'upsert': {
        const keys = (this.onConflict ?? 'id').split(',').map((k) => k.trim());
        const list = Array.isArray(this.payload) ? this.payload : [this.payload!];
        const touched: Row[] = [];
        for (const incoming of list) {
          const existing = rows.find((r) => keys.every((k) => r[k] === incoming[k]));
          if (existing) {
            Object.assign(existing, incoming, { updated_at: incoming.updated_at ?? now() });
            touched.push(existing);
          } else {
            const row = withDefaults(this.name, incoming);
            rows.push(row);
            touched.push(row);
          }
        }
        scheduleFlush();
        return this.returning || this.mode !== 'many' ? this.shape(touched) : { data: null, error: null };
      }
      case 'delete': {
        const hit = this.matching();
        const t = load();
        t[this.name] = rows.filter((r) => !hit.includes(r));
        scheduleFlush();
        return this.returning ? this.shape(hit) : { data: null, error: null };
      }
    }
  }

  then<A = Result, B = never>(
    onfulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    let result: Result;
    try {
      result = this.run();
    } catch (err) {
      result = { data: null, error: { message: (err as Error).message } };
    }
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }
}

// ---------------------------------------------------------------------------
// RPCs — local equivalents of the SQL functions in db/migrations
// ---------------------------------------------------------------------------

function rpc(fn: string, args: Record<string, unknown>): Result {
  switch (fn) {
    case 'claim_resume_job': {
      const jobs = table('resume_jobs');
      const existing = jobs.find((j) => j.idempotency_key === args.p_idempotency_key);
      if (!existing) {
        const row = withDefaults('resume_jobs', {
          user_id: args.p_user_id,
          idempotency_key: args.p_idempotency_key,
          content_hash: args.p_content_hash,
          status: 'queued',
        });
        jobs.push(row);
        scheduleFlush();
        return { data: [{ id: row.id, status: 'queued', is_new: true, requeued: false }], error: null };
      }
      if (existing.status === 'failed' || existing.status === 'cancelled') {
        Object.assign(existing, { status: 'queued', error: null, finished_at: null, updated_at: now() });
        scheduleFlush();
        return { data: [{ id: existing.id, status: 'queued', is_new: false, requeued: true }], error: null };
      }
      return { data: [{ id: existing.id, status: existing.status, is_new: false, requeued: false }], error: null };
    }
    case 'get_resume_job': {
      const job = table('resume_jobs').find((j) => j.id === args.p_job_id && j.user_id === args.p_user_id);
      if (!job) return { data: [], error: null };
      const resume = job.resume_id ? table('resumes').find((r) => r.id === job.resume_id) : null;
      return { data: [clone({ ...job, resume_data: resume?.resume_data ?? null })], error: null };
    }
    case 'get_primed_openers':
      return { data: null, error: null };
    case 'checkpoint_session': {
      const sess = table('interview_sessions').find((s) => s.id === args.p_session && s.user_id === args.p_owner);
      if (!sess) return { data: null, error: { message: 'not_found' } };
      if (sess.revision !== args.p_expected) return { data: null, error: { message: 'revision_conflict' } };
      const turns = table('interview_turns');
      const raw = typeof args.p_turns === 'string' ? JSON.parse(args.p_turns) : args.p_turns;
      const incoming = (Array.isArray(raw) ? raw : []) as Array<{ turnId: string; role: string; text: string }>;
      let seq = turns.filter((t) => t.session_id === sess.id && t.round === args.p_round).reduce((m, t) => Math.max(m, Number(t.seq ?? 0)), 0);
      for (const t of incoming) {
        if (turns.some((x) => x.session_id === sess.id && x.turn_uuid === t.turnId)) continue;
        turns.push(withDefaults('interview_turns', {
          session_id: sess.id,
          round: args.p_round,
          turn_uuid: t.turnId,
          seq: ++seq,
          role: t.role,
          text: t.text,
          status: 'complete',
        }));
      }
      const rounds = table('interview_rounds');
      let round = rounds.find((r) => r.session_id === sess.id && r.round === args.p_round);
      if (!round) {
        round = withDefaults('interview_rounds', { session_id: sess.id, round: args.p_round, status: 'active' });
        rounds.push(round);
      }
      Object.assign(round, { elapsed_ms: args.p_elapsed, updated_at: now() });
      if (args.p_code !== null && args.p_code !== undefined) round.code_text = args.p_code;
      if (args.p_lang !== null && args.p_lang !== undefined) round.code_language = args.p_lang;
      sess.revision = Number(sess.revision) + 1;
      sess.current_round = args.p_round;
      sess.updated_at = now();
      scheduleFlush();
      return { data: sess.revision, error: null };
    }
    default:
      return { data: null, error: { message: `RPC ${fn} is not available in local mode.` } };
  }
}

// ---------------------------------------------------------------------------
// Storage — files on disk, uploads via a local signed URL
// ---------------------------------------------------------------------------

const uploadTokens = new Map<string, { path: string; bucket: string; expires: number }>();

function safeJoin(bucket: string, path: string): string {
  const clean = `${bucket}/${path}`.replace(/\\/g, '/').split('/').filter((p) => p && p !== '..' && p !== '.').join('/');
  return join(STORAGE_DIR, clean);
}

export function writeLocalObject(bucket: string, path: string, bytes: Buffer): void {
  const file = safeJoin(bucket, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

export function readLocalObject(bucket: string, path: string): Buffer | null {
  const file = safeJoin(bucket, path);
  return existsSync(file) ? readFileSync(file) : null;
}

/** Validate and consume a local upload token. */
export function consumeUploadToken(token: string): { bucket: string; path: string } | null {
  const rec = uploadTokens.get(token);
  if (!rec || rec.expires < Date.now()) return null;
  uploadTokens.delete(token);
  return { bucket: rec.bucket, path: rec.path };
}

function storageBucket(bucket: string) {
  return {
    async list(prefix: string, opts?: { search?: string; limit?: number }) {
      const dir = safeJoin(bucket, prefix);
      if (!existsSync(dir)) return { data: [], error: null };
      const names = readdirSync(dir).filter((n) => !opts?.search || n.includes(opts.search));
      return { data: names.slice(0, opts?.limit ?? 100).map((name) => ({ name })), error: null };
    },
    async createSignedUploadUrl(path: string, _opts?: unknown) {
      const token = randomUUID();
      uploadTokens.set(token, { bucket, path, expires: Date.now() + 10 * 60_000 });
      return { data: { signedUrl: `/api/local-upload?token=${token}`, token, path }, error: null };
    },
    async download(path: string) {
      const buf = readLocalObject(bucket, path);
      if (!buf) return { data: null, error: { message: 'Object not found' } };
      return { data: new Blob([new Uint8Array(buf)]), error: null };
    },
    async remove(paths: string[]) {
      const removed: Array<{ name: string }> = [];
      for (const path of paths) {
        const file = safeJoin(bucket, path);
        if (existsSync(file)) {
          unlinkSync(file);
          removed.push({ name: path });
        }
      }
      return { data: removed, error: null };
    },
  };
}

// ---------------------------------------------------------------------------

export function localClient() {
  return {
    from: (name: string) => new Query(name),
    rpc: async (fn: string, args: Record<string, unknown> = {}) => rpc(fn, args),
    storage: { from: (bucket: string) => storageBucket(bucket) },
  };
}

export type LocalClient = ReturnType<typeof localClient>;
