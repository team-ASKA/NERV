import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const LIVE = {
  NODE_ENV: 'production',
  SITE_DOMAIN: 'learn.example.com',
  DATABASE_URL: 'postgres://nerv:a-password@postgres:5432/nerv',
  APP_SECRET: 'x'.repeat(64),
  AWS_REGION: 'ap-southeast-2',
};
const problems = (env: Record<string, string | undefined>): string[] => {
  try {
    loadConfig(env);
    return [];
  } catch (err) {
    if (err instanceof ConfigError) return err.problems;
    throw err;
  }
};

describe('settings of a live site', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nerv-config-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('are enough as init writes them, and strict without being asked', () => {
    const cfg = loadConfig(LIVE);
    expect(cfg).toMatchObject({ production: true, publicUrl: 'https://learn.example.com', origins: ['https://learn.example.com'], adminMfa: true, askDrafts: false, databaseElsewhere: false, databaseCa: null });
  });

  it('are all named at once when they are missing, without their values', () => {
    const found = problems({ NODE_ENV: 'production', APP_SECRET: 'too-short-to-be-safe' });
    for (const name of ['PUBLIC_URL', 'DATABASE_URL', 'APP_SECRET', 'AWS_REGION']) expect(found.join('\n')).toContain(name);
    expect(found.join('\n')).not.toContain('too-short-to-be-safe');
  });

  it('refuse an address without a certificate, and a secret that would be published', () => {
    expect(problems({ ...LIVE, SITE_DOMAIN: '', PUBLIC_URL: 'http://learn.example.com' })).toEqual([expect.stringContaining('https://')]);
    expect(problems({ ...LIVE, VITE_GEMINI_API_KEY: 'AIza' })).toEqual([expect.stringContaining('VITE_GEMINI_API_KEY')]);
    expect(problems({ ...LIVE, VITE_SARVAM_API_KEY: 'sk_test' })).toEqual([expect.stringContaining('VITE_SARVAM_API_KEY')]);
  });

  it('loads Sarvam speech settings with Indian bilingual panelist defaults', () => {
    expect(loadConfig({ ...LIVE, SARVAM_API_KEY: 'sk_live_test' }).ai).toMatchObject({
      sarvamKey: 'sk_live_test',
      sarvamTtsModel: 'bulbul:v4-flash',
      sarvamSttModel: 'saaras:v4',
      sarvamVoices: {
        hr: 'simran_enhi_companion',
        captain: 'shubh_enhi_banking',
        chief: 'shalini_enhi_customer',
      },
    });
    expect(loadConfig({ ...LIVE, SARVAM_API_KEY: 'sk_live_test', SARVAM_TTS_MODEL: 'bulbul:v3' }).ai.sarvamVoices).toEqual({
      hr: 'priya',
      captain: 'aditya',
      chief: 'roopa',
    });
    expect(loadConfig({ ...LIVE, SARVAM_API_KEY: 'sk_live_test', SARVAM_VOICE_HR: 'ishita_enhi_companion', SARVAM_VOICE_CAPTAIN: 'dev_en_conversational' }).ai.sarvamVoices).toMatchObject({
      hr: 'ishita_enhi_companion',
      captain: 'dev_en_conversational',
      chief: 'shalini_enhi_customer',
    });
  });

  it('name the models and voices, and take others', () => {
    expect(loadConfig(LIVE).ai).toMatchObject({ awsRegion: 'ap-southeast-2', bedrockLiveModel: 'openai.gpt-oss-120b', voices: { hr: { name: 'Kajal', engine: 'neural' }, captain: { name: 'Arjun', engine: 'generative' }, chief: { name: 'Kiara', engine: 'generative' } }, dailyLimit: 1_000 });
    expect(loadConfig({ ...LIVE, BEDROCK_LIVE_MODEL: 'global.openai.gpt-6-luna', POLLY_VOICE: 'Kiara:generative', AI_DAILY_LIMIT: '300' }).ai).toMatchObject({ bedrockLiveModel: 'global.openai.gpt-6-luna', voices: { hr: { name: 'Kiara', engine: 'generative' } }, dailyLimit: 300 });
    expect(problems({ ...LIVE, POLLY_VOICE_CHIEF: 'Kiara' })).toEqual([expect.stringContaining('POLLY_VOICE_CHIEF')]);
    expect(problems({ ...LIVE, AWS_REGION: 'Sydney' })).toEqual([expect.stringContaining('AWS_REGION')]);
  });

  it('take another language model as well, whole and by a safe address', () => {
    const other = { ...LIVE, LLM_URL: 'https://llm.example/v1/', LLM_KEY: 'key', LLM_MODEL: 'big' };
    expect(loadConfig(other).ai).toMatchObject({ otherUrl: 'https://llm.example/v1', otherModel: 'big', otherLiveModel: 'big' });
    expect(loadConfig({ ...other, LLM_URL: 'https://llm.example/v1/chat/completions', LLM_LIVE_MODEL: 'small' }).ai).toMatchObject({ otherUrl: 'https://llm.example/v1', otherLiveModel: 'small' });
    expect(problems({ ...other, LLM_URL: 'http://llm.example/v1' })).toEqual([expect.stringContaining('LLM_URL must start with https://')]);
    expect(problems({ ...other, LLM_URL: '', LLM_MODEL: '' })).toEqual([expect.stringContaining('LLM_URL'), expect.stringContaining('LLM_MODEL')]);
    expect(problems({ ...LIVE, LLM_URL: 'https://llm.example/v1' })).toEqual([expect.stringContaining('LLM_KEY'), expect.stringContaining('LLM_MODEL')]);
  });

  it('want a database elsewhere to be reached safely', () => {
    const elsewhere = { ...LIVE, DATABASE_ELSEWHERE: 'yes' };
    expect(problems(elsewhere)).toEqual([expect.stringContaining('sslmode=verify-full')]);
    expect(problems({ ...elsewhere, DATABASE_URL: `${LIVE.DATABASE_URL}?sslmode=verify-full` })).toEqual([]);
  });

  it('take the certificate of whoever hosts it, and notice a file that is none', () => {
    const env = { ...LIVE, DATABASE_ELSEWHERE: 'yes', DATABASE_URL: `${LIVE.DATABASE_URL}?sslmode=verify-full` };
    const good = join(dir, 'ca.pem');
    writeFileSync(good, '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n');
    expect(loadConfig({ ...env, DATABASE_CA_FILE: good }).databaseCa).toContain('MIIB');
    writeFileSync(join(dir, 'page.html'), '<html>Sign in</html>');
    for (const file of ['page.html', 'missing.pem']) expect(problems({ ...env, DATABASE_CA_FILE: join(dir, file) })).toEqual([expect.stringContaining('DATABASE_CA_FILE')]);
  });
});
