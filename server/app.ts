/**
 * The HTTP application: hooks that every request passes through, then the
 * routes. Nothing here starts listening, so tests drive the same thing.
 */

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { Socket } from 'node:net';
import { resolve } from 'node:path';
import Fastify, { LogController, type FastifyError, type FastifyReply } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { checkGate, loadCaller, type Gate } from './access.js';
import { hashToken } from './auth/tokens.js';
import { readToken, touchSession } from './auth/sessions.js';
import { isAway, isFull, isUniqueViolation, isUnstorable, ping, sql } from './db/index.js';
import { ApiError, forbidden, notFound } from './errors.js';
import { LIMITS, addressKey } from './lib/limits.js';
import { recordError } from './lib/problems.js';
import { ownPolicy, securityHeaders } from './lib/headers.js';
import { registerRoutes } from './routes/index.js';
import type { App, Services } from './services.js';

export const API = '/api/v1';

/** Who may use what. The tests walk through all of it. */
export interface Rule {
  method: string;
  path: string;
  gate: Gate;
  socket: boolean;
}
declare module 'fastify' {
  interface FastifyInstance {
    rules: readonly Rule[];
  }
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function buildApp(s: Services): Promise<App> {
  const { cfg, db } = s;
  const headers = securityHeaders(cfg);
  const app = Fastify({
    loggerInstance: s.log,
    // One line per request, written below without the address.
    logController: new LogController({ disableRequestLogging: true }),
    // Believe X-Forwarded-For only as far as our own proxies wrote it.
    trustProxy: cfg.proxies || false,
    bodyLimit: 256 * 1024,
    genReqId: () => randomUUID(),
    // Slow senders cannot hold connections open.
    requestTimeout: 60_000,
    connectionTimeout: 0,
    forceCloseConnections: 'idle',
    ajv: { customOptions: { coerceTypes: 'array', removeAdditional: false, useDefaults: true, allErrors: false } },
    // An address that cannot be read at all never gets as far as the hooks below.
    frameworkErrors: (_err, _req, reply) => void (reply as unknown as FastifyReply).headers(headers).status(400).send(new ApiError('validation', 'That address could not be read.').body()),
  }).withTypeProvider<TypeBoxTypeProvider>() as unknown as App;

  // JSON only: a form on another site cannot send it without asking first.
  app.removeContentTypeParser('text/plain');
  stopQuickly(app);
  await app.register(cookie);
  await app.register(websocket, { options: { maxPayload: 64 * 1024, perMessageDeflate: false } });
  app.decorateRequest('caller', null);

  app.addHook('onRequest', async (req, reply) => {
    reply.headers(headers);
    reply.header('x-request-id', req.id);
  });

  app.setErrorHandler(async (err: FastifyError | ApiError | Error, req, reply) => {
    const e = toApiError(err);
    if (e.status >= 500) {
      const place = `${req.method} ${req.routeOptions?.url ?? 'unknown'}`;
      req.log.error({ err, place }, 'request failed');
      // Not into a database that is not there: whoever asked would wait for that too.
      if (!isAway(err)) await recordError(db, place, err, req.id).catch(() => undefined);
    }
    if (e.options.retryAfter) reply.header('retry-after', String(e.options.retryAfter));
    return reply.status(e.status).send(e.body());
  });

  app.get('/healthz', { config: { quiet: true } }, async () => ({ ok: true }));
  app.get('/readyz', { config: { quiet: true } }, async (_req, reply) => {
    try {
      await ping(db);
      await db.one(sql`select 1 as ok from schema_migrations limit 1`);
      return { ok: true };
    } catch {
      return reply.status(503).send({ ok: false });
    }
  });

  const rules: Rule[] = [];
  app.decorate('rules', rules);
  await app.register(
    async (scope) => {
      const api = scope as unknown as App;
      guard(api, s, rules);
      registerRoutes(api, s);
    },
    { prefix: API },
  );

  const root = resolve(cfg.staticDir);
  const site = existsSync(resolve(root, 'index.html'));
  if (site) {
    await app.register(fastifyStatic, {
      root,
      index: false,
      // One route for each file there is. Any other address never reaches the disk.
      wildcard: false,
      setHeaders: (res, path) => {
        res.header('cache-control', cacheFor(path));
        const policy = ownPolicy(path);
        if (policy) res.header('content-security-policy', policy);
      },
      preCompressed: true,
    });
  }
  app.setNotFoundHandler(async (req, reply) => {
    const page = (req.method === 'GET' || req.method === 'HEAD') && !req.url.startsWith('/api') && !/\.[a-z0-9]{2,5}(\?|$)/i.test(req.url);
    if (site && page) return reply.header('cache-control', 'no-cache').type('text/html; charset=utf-8').sendFile('index.html');
    return reply.status(404).header('cache-control', 'no-store').send(new ApiError('not_found', 'That was not found.').body());
  });

  return app;
}

/** Milliseconds a stop leaves to the requests that are being answered. An object so tests can shorten it. */
export const STOP = { answers: 5_000 };

/** Everyone on the site waits for a restart, so stopping must not wait for anything that may take long. */
function stopQuickly(app: App): void {
  // Our proxy opens connections ahead of need. Node counts one that has carried nothing yet as busy.
  const unused = new Set<Socket>();
  app.server.on('connection', (c: Socket) => {
    unused.add(c);
    c.once('close', () => unused.delete(c));
  });
  app.addHook('onRequest', async (req) => void unused.delete(req.raw.socket));
  app.addHook('preClose', async () => {
    for (const c of unused) c.destroy();
    setTimeout(() => app.server.closeAllConnections(), STOP.answers).unref();
  });
}

/**
 * Who may come in, on every route of the API.
 *
 * These hooks belong to the routes, never to how an address looks. The router
 * also understands "/%61pi/v1/me" and "http://any.host/api/v1/me", so a check
 * that compared the address itself would let those through unseen.
 */
function guard(api: App, { cfg, db, limiter }: Services, rules: Rule[]): void {
  // A route without a rule about who may use it is a mistake, found at start.
  api.addHook('onRoute', (r) => {
    if (!r.config?.gate) throw new Error(`No access rule on ${String(r.method)} ${r.url}`);
    for (const method of [r.method].flat()) if (method !== 'HEAD') rules.push({ method, path: r.url.slice(API.length), gate: r.config.gate, socket: Boolean((r as { websocket?: boolean }).websocket) });
  });

  api.addHook('onRequest', async (req, reply) => {
    reply.header('cache-control', 'no-store');

    // Stops floods from one address. A whole classroom shares one, so it is generous.
    const address = addressKey(req.ip);
    limiter.enforce(`ip:${address}`, [{ max: 6_000, per: 60 }]);

    const upgrade = req.headers.upgrade?.toLowerCase() === 'websocket';
    if (!SAFE.has(req.method) || upgrade) {
      const origin = req.headers.origin;
      const ours = origin ? cfg.origins.includes(origin) : req.headers['sec-fetch-site'] === 'same-origin';
      if (!ours) throw forbidden('That request came from another site.');
    }

    const { gate, limit } = req.routeOptions.config;
    if (!gate) throw notFound();
    const token = readToken(cfg, req);
    if (token) {
      const found = await loadCaller(db, hashToken(token));
      req.caller = found?.caller ?? null;
      if (found?.stale) await touchSession(db, req, found.caller.sessionId, found.caller.user.id);
    }
    checkGate(gate, req.caller, cfg);
    const kind = limit ?? (SAFE.has(req.method) ? 'read' : 'write');
    limiter.enforce(`${kind}:${req.caller?.user.id ?? address}`, LIMITS[kind]);
  });

  api.addHook('onResponse', async (req, reply) => {
    if (req.routeOptions.config.quiet) return;
    // The route's pattern, not the address: addresses can carry personal details.
    req.log.info({ method: req.method, route: req.routeOptions.url ?? 'unknown', status: reply.statusCode, ms: Math.round(reply.elapsedTime), user: req.caller?.user.id }, 'request');
  });
}

/**
 * Built files have their contents in their names and never change. The page
 * itself is asked for every time: after an update an old copy would look for
 * files that are gone.
 */
export const cacheFor = (path: string): string =>
  /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : /\.html(\.br|\.gz)?$/.test(path) ? 'no-cache' : 'public, max-age=86400';

function toApiError(err: FastifyError | ApiError | Error): ApiError {
  if (err instanceof ApiError) return err;
  const f = err as FastifyError;
  if (f.validation?.length) {
    const v = f.validation[0]!;
    const field = (v.instancePath?.split('/').filter(Boolean).pop() ?? (v.params as { missingProperty?: string } | undefined)?.missingProperty ?? '').toString();
    return new ApiError('validation', field ? `Check the ${field.replace(/([A-Z])/g, ' $1').toLowerCase()} and try again.` : 'Check what you entered and try again.', { field });
  }
  if (isUniqueViolation(err)) return new ApiError('conflict', 'That already exists.');
  if (isUnstorable(err)) return new ApiError('validation', 'Check what you entered and try again.');
  if (isAway(err) || isFull(err)) return new ApiError('unavailable', 'NERV is not answering at the moment. Try again in a few seconds.', { retryAfter: 3 });
  switch (f.statusCode) {
    case 400:
      return new ApiError('validation', 'That request could not be read.');
    case 403:
    case 404:
    case 405:
      return new ApiError('not_found', 'That was not found.');
    case 413:
      return new ApiError('payload_too_large', 'That is too large to send.');
    case 415:
      return new ApiError('validation', 'Send JSON.');
    case 408:
      return new ApiError('validation', 'That took too long to arrive. Try again.', { retryable: true });
    default:
      return new ApiError('internal', 'Something went wrong on our side. Try again in a moment.');
  }
}
