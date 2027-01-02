/** How the model client behaves when the provider is slow, full, broken or gone. The provider here is a stand-in. */

import type { FastifyBaseLogger } from 'fastify';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiConfig } from '../config.js';
import type { Usage } from '../lib/usage.js';
import { Gate } from './gate.js';
import { LIVE, Llm, objectIn } from './llm.js';

type Behaviour = 'good' | 'hangs' | 'stalls' | 'limit' | 'broken' | 'keyless' | 'gone' | 'fussy' | 'forbidden' | 'closed' | 'thinks';
const provider = vi.hoisted(() => ({
  does: {} as Record<string, string>,
  signedOut: false,
  asked: [] as Array<{ proof?: string; model: string; stopped: boolean; body: Record<string, unknown>; url: string }>,
}));

vi.mock('./aws.js', async (original) => ({
  ...(await original<typeof import('./aws.js')>()),
  awsIn: () => ({
    warm: async () => undefined,
    sign: async (service: string) => {
      if (provider.signedOut) throw Object.assign(new Error('Could not load credentials from any providers'), { name: 'CredentialsProviderError' });
      return { authorization: `signed for ${service}` };
    },
  }),
}));
vi.mock('./http.js', async (original) => ({
  ...(await original<typeof import('./http.js')>()),
  aiFetch: (url: string, init: { body: string; signal: AbortSignal; headers: Record<string, string> }) => {
    const sent = JSON.parse(init.body) as { model: string; stream?: boolean };
    const { model, stream } = url.endsWith('/chat/completions') ? sent : { model: 'gemini', stream: false };
    const asked = { model, stopped: false, body: sent as unknown as Record<string, unknown>, url, proof: init.headers.authorization };
    provider.asked.push(asked);
    const how = provider.does[model] as Behaviour;
    const said = (m: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: m } }] })}\n\n`;
    const answer = (status: number, body: string, headers: Record<string, string> = {}) => new Response(body, { status, headers });
    return new Promise((resolve, reject) => {
      let body: ReadableStreamDefaultController | undefined;
      init.signal.addEventListener('abort', () => {
        asked.stopped = true;
        reject(init.signal.reason as Error);
        try {
          body?.error(init.signal.reason);
        } catch {
          /* it had ended */
        }
      });
      if (how === 'hangs') return;
      if (how === 'limit') return resolve(answer(429, '{"error":{"code":"rate_limit_exceeded"}}', { 'retry-after': '7' }));
      if (how === 'broken') return resolve(answer(503, 'no'));
      if (how === 'keyless') return resolve(answer(401, 'no'));
      if (how === 'forbidden') return resolve(answer(403, '{"message":"You don\'t have access to the model"}'));
      if (how === 'closed') return resolve(answer(403, '{"message":"The model is not available for this account. Contact AWS Sales."}'));
      if (how === 'fussy' && 'stream_options' in sent) return resolve(answer(400, '{"message":"extraneous key [stream_options] is not permitted"}'));
      if (how === 'fussy' && 'response_format' in sent) return resolve(answer(400, '{"message":"response_format is not supported"}'));
      if (how === 'gone') return resolve(answer(404, '{"error":{"message":"The model does not exist"}}'));
      if (model === 'gemini') return resolve(answer(200, JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"from":"gemini"}' }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } })));
      const thought = how === 'thinks' ? '<reasoning>{"not": "this"}</reasoning>' : '';
      if (!stream) return resolve(answer(200, JSON.stringify({ choices: [{ message: { content: `${thought}{"from":"${model}"}` } }], usage: { prompt_tokens: 7, completion_tokens: 3 } })));
      const text = new TextEncoder();
      resolve(new Response(new ReadableStream({
        start(c) {
          body = c;
          if (thought) for (const part of [thought.slice(0, 6), thought.slice(6)]) c.enqueue(text.encode(said(part)));
          c.enqueue(text.encode(said(`${model} `)));
          if (how === 'stalls') return;
          // A message cut in half by the network.
          const rest = `${said('says hello')}data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 3 } })}\n\ndata: [DONE]\n\n`;
          c.enqueue(text.encode(rest.slice(0, 30)));
          c.enqueue(text.encode(rest.slice(30)));
          c.close();
        },
      })));
    });
  },
}));

const AI = { awsRegion: 'ap-southeast-2', bedrockLiveModel: 'fast', bedrockModel: 'main', bedrockSpareModel: 'spare', otherUrl: '', otherKey: '', otherModel: '', otherLiveModel: '', geminiKey: '', geminiModel: 'gemini' } as AiConfig;
const OTHER = { otherUrl: 'https://llm.example/openai/v1', otherKey: 'o', otherModel: 'big', otherLiveModel: 'small' };
const usual = { ...LIVE };

function client(over: Partial<AiConfig> = {}, rpm = 0, spent = false) {
  const told: string[] = [];
  const used: Array<[string, number]> = [];
  const usage = { add: (_: unknown, metric: string, n: number) => used.push([metric, n]), over: () => spent } as unknown as Usage;
  const log = { warn: () => undefined } as unknown as FastifyBaseLogger;
  const llm = new Llm({ ...AI, ...over }, new Gate({ bedrock: rpm } as AiConfig['rpm']), usage, log, (_, m) => told.push(m));
  const hear = async (signal?: AbortSignal) => {
    let text = '';
    for await (const t of llm.stream('s', 'u', { signal })) text += t;
    return text;
  };
  return { llm, told, used, hear };
}
const models = () => provider.asked.map((a) => a.model);

beforeEach(() => {
  provider.does = { fast: 'good', main: 'good', spare: 'good', big: 'good', small: 'good', gemini: 'good' };
  provider.asked = [];
  provider.signedOut = false;
  Object.assign(LIVE, { hedge: 60, firstWords: 300, stall: 100, rest: 20_000 });
});
afterAll(() => Object.assign(LIVE, usual));

describe('a reply somebody is waiting for', () => {
  it('comes from the fast model alone when that answers', async () => {
    const c = client();
    expect(await c.hear()).toBe('fast says hello');
    expect(models()).toEqual(['fast']);
    expect(c.used).toEqual([['live_in', 7], ['live_out', 3]]);
    expect(c.told).toEqual([]);
  });

  it('comes from the next model when the first keeps quiet, and that one is left alone after the second time', async () => {
    const c = client();
    provider.does.fast = 'hangs';
    const began = performance.now();
    expect(await c.hear()).toBe('main says hello');
    expect(performance.now() - began).toBeLessThan(250);
    expect(provider.asked[0]!.stopped).toBe(true);
    await c.hear();
    provider.asked = [];
    await c.hear();
    expect(models()).toEqual(['main']);
    expect(c.told).toEqual([expect.stringMatching(/fast failed or was too slow/)]);
  });

  it('comes from the next model at once when the first is at its limit, and says so', async () => {
    const c = client();
    provider.does.fast = 'limit';
    expect(await c.hear()).toBe('main says hello');
    expect(await c.hear()).toBe('main says hello');
    expect(models()).toEqual(['fast', 'main', 'main']);
    expect(c.told).toEqual([expect.stringMatching(/fast was at its limit\. Raise/)]);
  });

  it('comes from Gemini when Bedrock is out of reach', async () => {
    const c = client({ geminiKey: 'g' });
    provider.does = { fast: 'broken', main: 'broken', spare: 'gone', gemini: 'good' };
    expect(await c.hear()).toBe('{"from":"gemini"}');
    expect(c.told).toEqual([expect.stringMatching(/no longer offers spare/)]);
  });

  it('is given up in good time when nobody answers', async () => {
    const c = client();
    provider.does = { fast: 'hangs', main: 'hangs', spare: 'hangs' };
    const began = performance.now();
    await expect(c.hear()).rejects.toThrow('in time');
    expect(performance.now() - began).toBeLessThan(450);
    expect(provider.asked.map((a) => a.stopped)).toEqual([true, true, true]);
  });

  it('ends when it stops half way, and never goes on in the words of another model', async () => {
    const c = client();
    provider.does.fast = 'stalls';
    let text = '';
    await expect((async () => {
      for await (const t of c.llm.stream('s', 'u')) text += t;
    })()).rejects.toThrow('part way');
    expect(text).toBe('fast ');
    expect(models()).toEqual(['fast']);
  });

  it('is dropped without complaint when the student goes on speaking', async () => {
    const c = client();
    provider.does.fast = 'hangs';
    for (let i = 0; i < 3; i++) {
      const stop = new AbortController();
      setTimeout(() => stop.abort(new Error('went on')), 20);
      await expect(c.hear(stop.signal)).rejects.toThrow();
    }
    provider.does.fast = 'good';
    expect(await c.hear()).toBe('fast says hello');
    expect(c.told).toEqual([]);
  });

  it('is counted when it is thrown away, before or after its first words', async () => {
    for (const how of ['hangs', 'stalls'] as const) {
      const c = client();
      provider.does.fast = how;
      const stop = new AbortController();
      setTimeout(() => stop.abort(new Error('went on')), 20);
      await expect((async () => {
        for await (const _ of c.llm.stream('s'.repeat(400), 'u'.repeat(30), { signal: stop.signal })) void _;
      })()).rejects.toThrow();
      expect(c.used).toEqual([['live_in', 100], ['live_out', how === 'stalls' ? 1 : 0]]);
    }
  });

  it('tells the administrator when the key or our own limit is the reason', async () => {
    const a = client();
    provider.does = { fast: 'keyless', main: 'keyless', spare: 'keyless' };
    await expect(a.hear()).rejects.toThrow('Amazon Bedrock refused us');
    expect(a.told[0]).toMatch(/^AWS refused this server/);
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const b = client({}, 1);
      provider.does.fast = 'good';
      await b.hear();
      await expect(b.hear()).rejects.toThrow();
    } finally {
      now.mockRestore();
    }
    await expect(client({ awsRegion: '' }).hear()).rejects.toThrow('No model provider');
  });
});

describe('work nobody is waiting for', () => {
  const read = (c: ReturnType<typeof client>) => c.llm.json('s', 'u', (v) => (v as { from: string }).from);

  it('uses the main model, then the spare, then Gemini', async () => {
    const c = client();
    expect((await read(c)).value).toBe('main');
    // Not the price of a live reply.
    expect(c.used.map(([metric]) => metric)).toEqual(['llm_in', 'llm_out']);
    provider.does.main = 'limit';
    expect((await read(client())).value).toBe('spare');
    provider.does.spare = 'broken';
    expect(await read(client({ geminiKey: 'g' }))).toMatchObject({ value: 'gemini', provider: 'gemini' });
    await expect(read(client())).rejects.toThrow('spare: 503');
  });

  it('asks again when the answer cannot be used, and then gives up', async () => {
    const c = client();
    let tries = 0;
    const { value } = await c.llm.json('s', 'u', () => (++tries === 2 ? 'fine' : null));
    expect([value, tries]).toEqual(['fine', 2]);
    await expect(c.llm.json('s', 'u', () => null)).rejects.toThrow('usable');
  });
});

describe('another service that speaks the OpenAI way', () => {
  const read = (c: ReturnType<typeof client>) => c.llm.json('s', 'u', (v) => (v as { from: string }).from);

  it('takes over when every model of Bedrock is at its limit, and is left alone before', async () => {
    const c = client(OTHER);
    expect(await c.hear()).toBe('fast says hello');
    expect(models()).toEqual(['fast']);
    Object.assign(provider.does, { fast: 'limit', main: 'limit', spare: 'limit' });
    provider.asked = [];
    expect(await c.hear()).toBe('small says hello');
    expect(models()).toEqual(['fast', 'main', 'spare', 'small']);
    // Not asked again while they rest.
    provider.asked = [];
    expect(await c.hear()).toBe('small says hello');
    expect(await read(c)).toMatchObject({ value: 'big', provider: 'llm.example', model: 'big' });
    expect(models()).toEqual(['small', 'big']);
    expect(provider.asked[0]!.url).toBe('https://llm.example/openai/v1/chat/completions');
  });

  it('does everything when there is no Region of Amazon', async () => {
    const c = client({ ...OTHER, awsRegion: '' });
    expect(c.llm.ready).toBe(true);
    expect(await c.hear()).toBe('small says hello');
    expect((await read(c)).value).toBe('big');
    expect(models()).toEqual(['small', 'big']);
    // Its prices are nearer to those of the models that write reports.
    expect(new Set(c.used.map(([metric]) => metric))).toEqual(new Set(['llm_in', 'llm_out']));
  });

  it('gets the bare request when it refuses a setting, and is not asked twice every time', async () => {
    const c = client({ ...OTHER, awsRegion: '' });
    Object.assign(provider.does, { small: 'fussy', big: 'fussy' });
    expect(await c.hear()).toBe('small says hello');
    expect(await c.hear()).toBe('small says hello');
    expect((await read(c)).value).toBe('big');
    expect(models()).toEqual(['small', 'small', 'small', 'big', 'big']);
    expect(Object.keys(provider.asked[4]!.body).sort()).toEqual(['max_completion_tokens', 'messages', 'model', 'temperature']);
    expect(c.told).toEqual([]);
  });

  it('never has its thoughts read out', async () => {
    const c = client({ ...OTHER, awsRegion: '' });
    Object.assign(provider.does, { small: 'thinks', big: 'thinks' });
    expect(await c.hear()).toBe('small says hello');
    expect((await read(c)).value).toBe('big');
  });

  it('is named with its setting when it refuses the key, and Gemini goes on', async () => {
    const c = client({ ...OTHER, awsRegion: '', geminiKey: 'g' });
    Object.assign(provider.does, { small: 'forbidden', big: 'forbidden' });
    expect((await read(c)).value).toBe('gemini');
    expect(models()).toEqual(['big', 'gemini']);
    expect(c.told[0]).toBe('llm.example refused the key, or does not let this account use big. Check LLM_KEY.');
  });

  it('is asked when Amazon refuses us', async () => {
    const c = client(OTHER);
    Object.assign(provider.does, { fast: 'keyless', main: 'keyless', spare: 'keyless' });
    expect((await read(c)).value).toBe('big');
    expect(models()).toEqual(['main', 'big']);
  });
});

describe('Amazon Bedrock', () => {
  it('gets signed requests at the door that knows the model', async () => {
    Object.assign(provider.does, { 'global.openai.gpt-6-luna': 'good' });
    const c = client({ bedrockLiveModel: 'global.openai.gpt-6-luna' });
    expect(await c.hear()).toBe('global.openai.gpt-6-luna says hello');
    expect(provider.asked[0]).toMatchObject({ url: 'https://bedrock-runtime.ap-southeast-2.amazonaws.com/openai/v1/chat/completions', proof: 'signed for bedrock' });
    // It takes no temperature.
    expect(provider.asked[0]!.body).not.toHaveProperty('temperature');
    await c.llm.json('s', 'u', (v) => v);
    expect(provider.asked[1]).toMatchObject({ model: 'main', url: 'https://bedrock-mantle.ap-southeast-2.api.aws/v1/chat/completions', proof: 'signed for bedrock-mantle' });
  });

  it('goes on with the next model when this account may not use the first', async () => {
    provider.does.fast = 'closed';
    const c = client();
    expect(await c.hear()).toBe('main says hello');
    expect(await c.hear()).toBe('main says hello');
    expect(models()).toEqual(['fast', 'main', 'main']);
    expect(c.told).toEqual([expect.stringMatching(/no longer offers fast, or not to this account/)]);
  });

  it('says what to do when there are no credentials', async () => {
    provider.signedOut = true;
    const c = client();
    await expect(c.hear()).rejects.toThrow('refused us');
    expect(c.told[0]).toMatch(/aws login/);
    expect(models()).toEqual([]);
  });

  it('is not asked at all once enough was spent today', async () => {
    const c = client({}, 0, true);
    await expect(c.hear()).rejects.toThrow('spending limit');
    await expect(c.llm.json('s', 'u', (v) => v)).rejects.toThrow('spending limit');
    expect(models()).toEqual([]);
  });
});

describe('the JSON in a reply', () => {
  it('is found when the model opens it twice, talks around it, or puts braces inside', () => {
    expect(objectIn('{\n{"a": {"b": 1}}')).toEqual({ a: { b: 1 } });
    expect(objectIn('{"{"a": "b"}')).toEqual({ a: 'b' });
    expect(objectIn('{ {\n "a": 1 }\n}'.slice(0, -2))).toEqual({ a: 1 });
    expect(objectIn('Here: ```json\n{"a": "x } {"}\n```')).toEqual({ a: 'x } {' });
  });

  it('is never a part of a broken answer', () => {
    expect(objectIn('{"answers": [{"mark": 1}, {"mark": 2}')).toBeUndefined();
    expect(objectIn('nothing here')).toBeUndefined();
  });
});
