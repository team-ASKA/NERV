/**
 * Serves the Vercel-style handlers in `api/` from the Vite dev server, so the
 * whole product (SPA + API) runs on one origin with `npm run dev` — no Vercel
 * CLI, no second process.
 *
 * Handlers are loaded through Vite's SSR module graph, so they are TypeScript,
 * hot-reloaded on edit, and resolve `shared/` exactly as the bundler does. The
 * request/response objects are Node's own, augmented with the handful of
 * Vercel helpers the handlers use (`req.query`, `req.body`, `res.status`,
 * `res.json`, `res.send`).
 */

import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';

interface Route {
  file: string;
  segments: string[];
  dynamic: number;
}

const MAX_BODY = 12 * 1024 * 1024;

/**
 * On-device ML runtime assets (see scripts/copy-assets.mjs). Served raw: the
 * ONNX Runtime glue is an `.mjs` loaded with a runtime `import()`, which Vite's
 * transform middleware would otherwise intercept and refuse (it lives in
 * public/).
 */
const RAW_PREFIXES = ['/vad/', '/mediapipe/', '/models/'];
const MIME: Record<string, string> = {
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.task': 'application/octet-stream',
};

function scan(apiDir: string): Route[] {
  const out: Route[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name.startsWith('_')) continue;
        walk(full);
      } else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name) && !name.endsWith('.d.ts')) {
        const rel = relative(apiDir, full).split(sep).join('/').replace(/\.ts$/, '');
        const segments = rel.split('/');
        if (segments[segments.length - 1] === 'index') segments.pop();
        out.push({ file: full, segments, dynamic: segments.filter((s) => s.startsWith('[')).length });
      }
    }
  };
  walk(apiDir);
  // Static routes win over dynamic ones; more specific (longer) first.
  return out.sort((a, b) => a.dynamic - b.dynamic || b.segments.length - a.segments.length);
}

function match(routes: Route[], path: string): { route: Route; params: Record<string, string> } | null {
  const parts = path.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  for (const route of routes) {
    if (route.segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      const seg = route.segments[i]!;
      if (seg.startsWith('[') && seg.endsWith(']')) params[seg.slice(1, -1)] = parts[i]!;
      else if (seg !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { route, params };
  }
  return null;
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseBody(raw: Buffer, contentType: string): unknown {
  if (raw.length === 0) return undefined;
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch {
      return raw.toString('utf8');
    }
  }
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  }
  if (contentType.startsWith('text/')) return raw.toString('utf8');
  return raw;
}

function augment(res: ServerResponse) {
  const r = res as ServerResponse & {
    status: (code: number) => typeof r;
    json: (body: unknown) => typeof r;
    send: (body: unknown) => typeof r;
  };
  r.status = (code: number) => {
    r.statusCode = code;
    return r;
  };
  r.json = (body: unknown) => {
    if (!r.headersSent) r.setHeader('Content-Type', 'application/json; charset=utf-8');
    r.end(JSON.stringify(body));
    return r;
  };
  r.send = (body: unknown) => {
    if (Buffer.isBuffer(body) || typeof body === 'string') r.end(body);
    else r.json(body);
    return r;
  };
  return r;
}

/**
 * Server-side keys (.env, no VITE_ prefix) are re-read whenever the file
 * changes, so pasting a key in takes effect on the next request — no restart.
 * (VITE_ client values still need a restart; they are compiled into the page.)
 */
let envStamp = '';

/** Minimal KEY=value parser (comments, optional quotes). Later files win. */
function parseEnvFiles(root: string, files: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of files) {
    let text: string;
    try {
      text = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m || line.trimStart().startsWith('#')) continue;
      let v = m[2]!;
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      else v = v.replace(/\s+#.*$/, '');
      out[m[1]!] = v;
    }
  }
  return out;
}

function refreshServerEnv(root: string, mode: string): void {
  const files = ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`];
  const stamp = files
    .map((f) => {
      try {
        return `${f}:${statSync(join(root, f)).mtimeMs}`;
      } catch {
        return `${f}:-`;
      }
    })
    .join('|');
  if (stamp === envStamp) return;
  const first = envStamp === '';
  envStamp = stamp;
  for (const [key, value] of Object.entries(parseEnvFiles(root, files))) {
    if (key.startsWith('VITE_')) continue;
    process.env[key] = value;
  }
  if (!first) console.info('[api] .env changed — server keys reloaded.');
}

export function apiPlugin(): Plugin {
  let routes: Route[] = [];
  let apiDir = '';

  return {
    name: 'nerv-local-api',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      apiDir = join(server.config.root, 'api');
      routes = scan(apiDir);
      const rescan = (file: string) => {
        if (file.startsWith(apiDir)) routes = scan(apiDir);
      };
      server.watcher.on('add', rescan);
      server.watcher.on('unlink', rescan);

      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        if (!RAW_PREFIXES.some((p) => path.startsWith(p))) return next();
        const file = join(server.config.root, 'public', ...path.split('/').filter((p) => p && p !== '..'));
        if (!existsSync(file) || !statSync(file).isFile()) return next();
        const ext = file.slice(file.lastIndexOf('.'));
        res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
        res.setHeader('Content-Length', String(statSync(file).size));
        res.setHeader('Cache-Control', 'public, max-age=3600');
        createReadStream(file).pipe(res);
      });

      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next();
        refreshServerEnv(server.config.root, server.config.mode);

        const found = match(routes, url.pathname.slice('/api'.length));
        const out = augment(res);
        if (!found) {
          out.status(404).json({ error: { code: 'not_found', message: `No API route for ${url.pathname}` } });
          return;
        }

        try {
          const raw = req.method === 'GET' || req.method === 'HEAD' ? Buffer.alloc(0) : await readBody(req);
          const query: Record<string, string | string[]> = {};
          for (const [k, v] of url.searchParams) {
            const prev = query[k];
            query[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
          }
          Object.assign(query, found.params);
          const vreq = req as IncomingMessage & { query: typeof query; body: unknown; cookies: Record<string, string> };
          vreq.query = query;
          vreq.body = parseBody(raw, String(req.headers['content-type'] ?? ''));
          vreq.cookies = {};

          const mod = (await server.ssrLoadModule(found.route.file)) as { default?: (q: unknown, s: unknown) => unknown };
          if (typeof mod.default !== 'function') throw new Error(`${found.route.file} has no default export`);
          await mod.default(vreq, out);
        } catch (err) {
          server.config.logger.error(`[api] ${req.method} ${url.pathname} failed: ${(err as Error)?.stack ?? err}`);
          if (!res.headersSent) {
            out.status(500).json({ error: { code: 'internal', message: 'The server hit an error handling that request.' } });
          } else {
            res.end();
          }
        }
      });
    },
  };
}
