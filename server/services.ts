/** Everything a route needs, built once and passed in, so tests can swap any part. */

import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Gate } from './ai/gate.js';
import { Llm, type Model } from './ai/llm.js';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { registerJobs } from './jobs/index.js';
import { Jobs } from './jobs/queue.js';
import { Cet } from './learning/cet.js';
import { Content } from './learning/content.js';
import { Limiter } from './lib/limits.js';
import { makeMailer, type Mailer } from './lib/mail.js';
import { teller } from './lib/problems.js';
import { Usage } from './lib/usage.js';
import { Clips } from './voice/clips.js';
import { SarvamSpeech } from './voice/sarvam.js';
import { AmazonSpeech, type Speech } from './voice/speech.js';

export interface Services {
  cfg: Config;
  db: Db;
  log: FastifyBaseLogger;
  limiter: Limiter;
  mail: Mailer;
  usage: Usage;
  model: Model;
  content: Content;
  cet: Cet;
  speech: Speech;
  clips: Clips;
  jobs: Jobs;
}

export type App = FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, FastifyBaseLogger, TypeBoxTypeProvider>;

export function makeServices(cfg: Config, db: Db, log: FastifyBaseLogger, swap: Partial<Pick<Services, 'model' | 'speech' | 'mail' | 'limiter'>> = {}): Services {
  const usage = new Usage(db, log, 15_000, cfg.ai.dailyLimit);
  const gate = new Gate(cfg.ai.rpm);
  const tell = teller(db, log);
  const model = swap.model ?? new Llm(cfg.ai, gate, usage, log, tell);
  const speech = swap.speech ?? (cfg.ai.sarvamKey ? new SarvamSpeech(cfg.ai, gate, usage, log, tell) : new AmazonSpeech(cfg.ai, gate, usage, log, tell));
  const s: Services = {
    cfg, db, log, usage, model, speech,
    limiter: swap.limiter ?? new Limiter(),
    mail: swap.mail ?? makeMailer(cfg, log),
    content: new Content(db, cfg, model),
    cet: new Cet(db, cfg),
    clips: new Clips(db, speech, log),
    jobs: new Jobs(db, log, cfg.reportConcurrency),
  };
  registerJobs(s);
  return s;
}
