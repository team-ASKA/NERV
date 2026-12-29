import pino from 'pino';
import type { FastifyBaseLogger } from 'fastify';

export const makeLog = (level: string): FastifyBaseLogger =>
  pino({
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    serializers: {
      // Only these fields: a database error also carries the values, which can be personal.
      err: (e: Error & { code?: string }) => ({ type: e?.name, message: e?.message, code: e?.code, stack: e?.stack }),
    },
  }) as unknown as FastifyBaseLogger;
