/**
 * Settings, read once from the environment and checked before anything starts.
 * Every problem is reported at the same time, by name, never by value.
 */

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Panelist } from '../shared/panel.js';

export interface Config {
  production: boolean;
  test: boolean;
  /** web answers requests, jobs writes reports, all does both. */
  role: 'all' | 'web' | 'jobs';
  host: string;
  port: number;
  /** Where people open the site, for links and origin checks. No trailing slash. */
  publicUrl: string;
  origins: string[];
  /** Addresses whose X-Forwarded-For is believed: our own reverse proxy. Empty trusts nobody. */
  proxies: string;
  databaseUrl: string | null;
  /** The certificate of whoever hosts the database, when it is their own. */
  databaseCa: string | null;
  /** The database is not ours, and neither are its backups. */
  databaseElsewhere: boolean;
  poolSize: number;
  dataDir: string;
  secret: string;
  staticDir: string;
  smtpUrl: string | null;
  mailFrom: string;
  /** Administrators must use a second factor. */
  adminMfa: boolean;
  /** Ask questions nobody has approved yet. Never in production. */
  askDrafts: boolean;
  supportContact: string;
  logLevel: string;
  reportConcurrency: number;
  ai: AiConfig;
}

export interface AiConfig {
  /** Where Amazon's services are used: Bedrock thinks, Polly speaks, Transcribe hears. Empty: none of them. */
  awsRegion: string;
  /** Reports, marking and lessons. */
  bedrockModel: string;
  /** Live reactions, where speed matters most. */
  bedrockLiveModel: string;
  bedrockSpareModel: string;
  /**
   * Any other service that speaks the OpenAI way: asked when Bedrock cannot answer.
   * The address is the part before /chat/completions. Empty when there is none.
   */
  otherUrl: string;
  otherKey: string;
  otherModel: string;
  otherLiveModel: string;
  geminiKey: string;
  geminiModel: string;
  /** Sarvam AI key: when set, Sarvam Bulbul speaks with Indian voices and Saaras hears English, Hindi & Hinglish. */
  sarvamKey: string;
  sarvamTtsModel: string;
  sarvamSttModel: string;
  /** Sarvam Bulbul speaker names for the three panelists. */
  sarvamVoices: Record<Panelist, string>;
  /** Amazon Polly's names for the three on the panel. */
  voices: Record<Panelist, Voice>;
  /** Requests a minute allowed by each provider account. 0 means not limited here. */
  rpm: Record<Provider, number>;
  /** Rupees that all AI services together may cost in one day, by our own estimate. 0 means no limit. */
  dailyLimit: number;
}

export interface Voice {
  name: string;
  engine: string;
}

export type Provider = 'bedrock' | 'other' | 'gemini' | 'polly' | 'transcribe' | 'sarvam';

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`The settings are not usable:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }
}

type Env = Record<string, string | undefined>;

/** Development keeps its own secret, so signing in survives a restart. */
function localSecret(dir: string): string {
  const file = join(dir, 'secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const made = randomBytes(32).toString('hex');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, made, { mode: 0o600 });
  return made;
}

export function loadConfig(env: Env = process.env): Config {
  const s = (name: string, otherwise = '') => (env[name] ?? '').trim() || otherwise;
  const problems: string[] = [];
  const int = (name: string, otherwise: number, min: number, max: number) => {
    const raw = s(name);
    if (!raw) return otherwise;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) {
      problems.push(`${name} must be a whole number from ${min} to ${max}.`);
      return otherwise;
    }
    return n;
  };

  const production = env.NODE_ENV === 'production';
  const test = env.NODE_ENV === 'test' || Boolean(env.VITEST);
  const port = int('PORT', production ? 8080 : 8787, 1, 65_535);
  const dataDir = s('DATA_DIR', '.nerv-data');

  let publicUrl = s('PUBLIC_URL') || (s('SITE_DOMAIN') ? `https://${s('SITE_DOMAIN')}` : '') || (production ? '' : 'http://localhost:5173');
  if (publicUrl) {
    try {
      const u = new URL(publicUrl);
      if (production && u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) {
        problems.push('PUBLIC_URL must start with https:// in production.');
      }
      publicUrl = u.origin;
    } catch {
      problems.push('PUBLIC_URL is not a web address.');
    }
  } else problems.push('PUBLIC_URL is not set. Example: https://learn.example.com');

  const role = s('ROLE', 'all');
  if (!['all', 'web', 'jobs'].includes(role)) problems.push('ROLE must be all, web or jobs.');

  const databaseUrl = s('DATABASE_URL') || null;
  const databaseElsewhere = s('DATABASE_ELSEWHERE') !== '';
  // Without it the driver would connect in the open and say nothing.
  if (databaseUrl && databaseElsewhere && !/[?&]sslmode=/.test(databaseUrl)) {
    problems.push('DATABASE_URL does not say how the connection is protected. Add ?sslmode=verify-full at its end.');
  }
  let databaseCa: string | null = null;
  if (s('DATABASE_CA_FILE')) {
    try {
      databaseCa = readFileSync(s('DATABASE_CA_FILE'), 'utf8');
    } catch {
      // Said below, together with a file that is something else.
    }
    if (!databaseCa?.includes('BEGIN CERTIFICATE')) problems.push('DATABASE_CA_FILE is not a certificate that can be read.');
  }
  let secret = s('APP_SECRET');
  if (production) {
    if (!databaseUrl) problems.push('DATABASE_URL is not set.');
    if (secret.length < 32) problems.push('APP_SECRET must be at least 32 characters. Make one with: openssl rand -hex 32');
    if (!s('AWS_REGION')) problems.push('AWS_REGION is not set. The interviewer thinks, speaks and hears with the services there. Example: ap-southeast-2');
  } else if (!secret) secret = test ? 'test-secret-test-secret-test-secret' : localSecret(dataDir);

  const otherUrl = s('LLM_URL').replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  if (otherUrl || s('LLM_KEY')) {
    // The answers of students go there.
    if (!/^https:\/\/[^/]/.test(otherUrl) && !/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)[:/]/.test(otherUrl)) problems.push('LLM_URL must start with https://. Example: https://llm.example.com/v1');
    if (!s('LLM_KEY')) problems.push('LLM_KEY is needed with LLM_URL.');
    if (!s('LLM_MODEL')) problems.push('LLM_MODEL is needed with LLM_URL.');
  }

  if (s('AWS_REGION') && !/^[a-z]{2}(-[a-z]+)+-\d$/.test(s('AWS_REGION'))) problems.push('AWS_REGION is not the name of a Region. Example: ap-southeast-2');
  const voice = (name: string, otherwise: string): Voice => {
    const m = /^([A-Z][A-Za-z]+):(neural|generative|long-form|standard)$/.exec(s(name, otherwise));
    if (!m) problems.push(`${name} must be a voice of Amazon Polly and how it is made. Example: Kajal:neural`);
    return { name: m?.[1] ?? '', engine: m?.[2] ?? '' };
  };

  const sarvamTtsModel = s('SARVAM_TTS_MODEL', 'bulbul:v4-flash');
  const sarvamDefaults = sarvamTtsModel === 'bulbul:v3'
    ? { hr: 'priya', captain: 'aditya', chief: 'roopa' }
    : { hr: 'simran_enhi_companion', captain: 'shubh_enhi_banking', chief: 'shalini_enhi_customer' };

  const smtpUrl = s('SMTP_URL') || null;
  if (smtpUrl && !/^smtps?:\/\//.test(smtpUrl)) problems.push('SMTP_URL must look like smtps://user:password@mail.example.com:465');
  if (smtpUrl && !s('MAIL_FROM')) problems.push('MAIL_FROM is needed with SMTP_URL. Example: NERV <no-reply@example.com>');

  const config: Config = {
    production,
    test,
    role: role as Config['role'],
    host: s('HOST', production ? '0.0.0.0' : '127.0.0.1'),
    port,
    publicUrl,
    origins: [publicUrl, ...(production ? [] : [`http://localhost:${port}`, `http://127.0.0.1:${port}`, 'http://localhost:5173', 'http://127.0.0.1:5173'])],
    // Caddy reaches us over the private container network. Nothing else should be able to.
    proxies: s('TRUSTED_PROXIES', production ? 'loopback,uniquelocal' : ''),
    databaseUrl,
    databaseCa,
    databaseElsewhere,
    poolSize: int('DATABASE_POOL', 12, 2, 100),
    dataDir,
    secret,
    staticDir: s('STATIC_DIR', 'dist'),
    smtpUrl,
    mailFrom: s('MAIL_FROM'),
    adminMfa: production && s('ADMIN_MFA', 'required') !== 'optional',
    askDrafts: !production,
    supportContact: s('SUPPORT_CONTACT'),
    logLevel: s('LOG_LEVEL', test ? 'silent' : 'info'),
    reportConcurrency: int('REPORT_CONCURRENCY', 4, 1, 20),
    ai: {
      awsRegion: s('AWS_REGION'),
      bedrockModel: s('BEDROCK_MODEL', 'openai.gpt-oss-120b'),
      bedrockLiveModel: s('BEDROCK_LIVE_MODEL', 'openai.gpt-oss-120b'),
      bedrockSpareModel: s('BEDROCK_SPARE_MODEL', 'qwen.qwen3-32b'),
      otherUrl,
      otherKey: s('LLM_KEY'),
      otherModel: s('LLM_MODEL'),
      otherLiveModel: s('LLM_LIVE_MODEL', s('LLM_MODEL')),
      geminiKey: s('GEMINI_API_KEY'),
      geminiModel: s('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
      sarvamKey: s('SARVAM_API_KEY'),
      sarvamTtsModel,
      sarvamSttModel: s('SARVAM_STT_MODEL', 'saaras:v4'),
      sarvamVoices: {
        hr: s('SARVAM_VOICE_HR', s('SARVAM_TTS_SPEAKER', sarvamDefaults.hr)),
        captain: s('SARVAM_VOICE_CAPTAIN', sarvamDefaults.captain),
        chief: s('SARVAM_VOICE_CHIEF', sarvamDefaults.chief),
      },
      voices: { hr: voice('POLLY_VOICE', 'Kajal:neural'), captain: voice('POLLY_VOICE_CAPTAIN', 'Arjun:generative'), chief: voice('POLLY_VOICE_CHIEF', 'Kiara:generative') },
      rpm: {
        bedrock: int('BEDROCK_RPM', 0, 0, 100_000),
        other: int('LLM_RPM', 0, 0, 100_000),
        gemini: int('GEMINI_RPM', 0, 0, 100_000),
        polly: int('POLLY_RPM', 0, 0, 100_000),
        transcribe: int('TRANSCRIBE_RPM', 0, 0, 100_000),
        sarvam: int('SARVAM_RPM', 0, 0, 100_000),
      },
      dailyLimit: int('AI_DAILY_LIMIT', 1_000, 0, 1_000_000),
    },
  };
  for (const name of Object.keys(env)) {
    if (/^VITE_.*(SECRET|PASSWORD|AWS|GEMINI|LLM|SARVAM|DATABASE)/.test(name) && s(name)) problems.push(`${name} would be compiled into the public page. Remove it.`);
  }
  if (problems.length) throw new ConfigError(problems);
  return config;
}
