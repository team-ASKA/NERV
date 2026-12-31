/**
 * The language model. Amazon Bedrock first, its other models when the first is
 * busy or retired, then the second service if the settings name one, then Gemini.
 *
 * A reply that a student is waiting for is not left to one model: when the
 * first keeps quiet, the next is asked as well, and whoever begins first is
 * heard. Once any words have been passed on, a failure is an error: two half
 * replies are never joined together.
 */

import type { FastifyBaseLogger } from 'fastify';
import type { AiConfig } from '../config.js';
import { ApiError } from '../errors.js';
import type { Tell } from '../lib/problems.js';
import { OVERRUN, SPENT, type Payer, type Usage } from '../lib/usage.js';
import { Breaker } from './breaker.js';
import { awsIn, meaning, NOT_ADMITTED } from './aws.js';
import type { Gate } from './gate.js';
import { aiFetch, deadline, warm } from './http.js';
import { quickest } from './quickest.js';
import { Aloud, aloud } from './thoughts.js';

export interface AskOptions {
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Nobody is waiting: a busy provider is waited for instead of skipped. */
  patient?: boolean;
  payer?: Payer | null;
}

export class ModelError extends ApiError {
  constructor(message: string, readonly retry = true) {
    super('upstream', message, { retryable: retry });
  }
}

export interface Model {
  readonly ready: boolean;
  /** Opens a connection if there has been none for a while, so that the next reply does not wait for one. */
  warm(): void;
  /** Words that somebody is waiting to hear, as they are written. */
  stream(system: string, user: string, o?: AskOptions): AsyncGenerator<string, void>;
  /** One JSON object, checked by `parse`. A bad reply is asked for once more, then it is an error, never a guess. */
  json<T>(system: string, user: string, parse: (raw: unknown) => T | null, o?: AskOptions): Promise<{ value: T; provider: string; model: string }>;
}

/** A service that speaks the OpenAI way, with its models in the order in which they are asked. */
export interface Place {
  id: 'bedrock' | 'other';
  /** As the administrator knows it. */
  name: string;
  /** The Region at Amazon, or the address without /chat/completions. */
  at: string;
  /** Empty at Amazon, where requests are signed. */
  key: string;
  /** What to look at when it refuses us. */
  check: string;
  /** The setting for the most requests a minute. */
  limit: string;
  /** Somebody is waiting. */
  live: string[];
  /** Nobody is. */
  calm: string[];
}

/** The services that the settings name, best first. */
export function placesOf(ai: AiConfig): Place[] {
  const places: Place[] = [];
  const some = (models: string[]) => [...new Set(models.filter(Boolean))];
  if (ai.awsRegion) {
    places.push({
      id: 'bedrock', name: 'Amazon Bedrock', at: ai.awsRegion, key: '', check: NOT_ADMITTED, limit: 'BEDROCK_RPM',
      live: some([ai.bedrockLiveModel, ai.bedrockModel, ai.bedrockSpareModel]), calm: some([ai.bedrockModel, ai.bedrockSpareModel]),
    });
  }
  if (ai.otherUrl && ai.otherKey) {
    places.push({
      id: 'other', name: new URL(ai.otherUrl).host, at: ai.otherUrl, key: ai.otherKey, check: 'Check LLM_KEY.', limit: 'LLM_RPM',
      live: some([ai.otherLiveModel, ai.otherModel]), calm: some([ai.otherModel, ai.otherLiveModel]),
    });
  }
  return places;
}

/** Bedrock has two doors: names that begin with an area, such as global.openai.gpt-6-luna, are only known behind the older one. */
const older = (model: string): boolean => /^(global|apac|au|us|eu|jp)\./.test(model);
export function chatUrl({ id, at }: Place, model: string): string {
  if (id === 'other') return `${at}/chat/completions`;
  return older(model) ? `https://bedrock-runtime.${at}.amazonaws.com/openai/v1/chat/completions` : `https://bedrock-mantle.${at}.api.aws/v1/chat/completions`;
}

/** One request, with whatever that service takes as proof of who we are. */
export async function post(place: Place, request: { model: string }, signal: AbortSignal): Promise<Response> {
  const url = chatUrl(place, request.model);
  const body = JSON.stringify(request);
  const headers = place.key
    ? { authorization: `Bearer ${place.key}`, 'content-type': 'application/json' }
    : await awsIn(place.at).sign(older(request.model) ? 'bedrock' : 'bedrock-mantle', url, body);
  return aiFetch(url, { method: 'POST', headers, body, signal });
}

/** One model at one service. */
interface Seat {
  place: Place;
  model: string;
}
const idOf = ({ place, model }: Seat): string => `${place.id} ${model}`;

/** Connections close themselves after about a minute without use. */
const IDLE_MS = 40_000;
/** Where problems are listed for the administrator: the first need a person, the second usually pass. */
const ACCOUNT = 'AI account';
const PLACE = 'AI model';
/** How a service says that a model is not to be had here, today or ever. */
export const GONE = /decommission|deprecat|not found|does not exist|no access|not supported|not available|identifier is invalid/i;
/** How a service says that the limit is not the one for a minute. */
export const DAILY = /per day/i;
/** Letters in one token, measured on our own prompts. For replies that were given up half way: what those used is never said. */
const LETTERS = 4.3;

/** Milliseconds, for replies that somebody is waiting to hear. An object so tests can shorten them. */
export const LIVE = {
  /** Wait long enough for normal Bedrock latency before hedging to a second model, avoiding double-billed input tokens. */
  hedge: 1_800,
  /** No words from anyone by then: the interview goes on without them. */
  firstWords: 4_500,
  /** It began, and then nothing more came. */
  stall: 3_000,
  /** A model that failed or was too slow twice in a row is asked last for this long. */
  rest: 20_000,
};

interface Tokens {
  prompt_tokens?: number;
  completion_tokens?: number;
}
type Response = Awaited<ReturnType<typeof aiFetch>>;

/** One model said no. `after` is how many seconds it asked us to wait, `final` that the others would say the same. */
class Refusal extends ModelError {
  constructor(message: string, readonly after = 0, readonly final = false) {
    super(message, !final);
  }
}

const asModelError = (err: unknown): ApiError => (err instanceof ApiError ? err : new ModelError((err as Error).message));

/** The JSON object in a reply. Asked for JSON, the models on Bedrock often open it twice: `{ {"answers": ...}`, or `{"{"answers": ...}`. */
export function objectIn(text: string): unknown {
  const to = text.lastIndexOf('}') + 1;
  for (let from = text.indexOf('{'), tries = 0; from >= 0 && from < to && tries < 2; from = text.indexOf('{', from + 1), tries++) {
    try {
      return JSON.parse(text.slice(from, to));
    } catch {
      // A second brace after nothing but white space, or a stray quotation mark, is the real beginning. Any other is a part of the answer.
      if (!/^\{\s*"?\s*\{/.test(text.slice(from))) return undefined;
    }
  }
  return undefined;
}

export class Llm implements Model {
  /** Models the provider has refused outright, skipped for the rest of this run. */
  private readonly retired = new Set<string>();
  /** Models at their limit, and models that do not answer. Each has a limit of its own. */
  private readonly breakers = new Map<string, Breaker>();
  private readonly places: Place[];
  /** Models that refuse a setting which others know. They get the bare request. */
  private readonly plain = new Set<string>();
  private lastUsed = 0;
  constructor(
    private readonly ai: AiConfig, private readonly gate: Gate, private readonly usage: Usage, private readonly log: FastifyBaseLogger, private readonly tell: Tell = () => undefined,
  ) {
    this.places = placesOf(ai);
  }

  get ready(): boolean {
    return this.places.length > 0 || Boolean(this.ai.geminiKey);
  }
  warm(): void {
    const now = Date.now();
    if (!this.places[0] || now - this.lastUsed < IDLE_MS) return;
    this.lastUsed = now;
    void warm(chatUrl(this.places[0], this.places[0].live[0]!));
    if (this.ai.awsRegion) void awsIn(this.ai.awsRegion).warm().catch(() => undefined);
  }

  private breaker(seat: Seat): Breaker {
    const id = idOf(seat);
    let b = this.breakers.get(id);
    if (!b) this.breakers.set(id, (b = new Breaker({ after: 2, restMs: LIVE.rest })));
    return b;
  }
  private usable(kind: 'live' | 'calm'): Seat[] {
    const known = this.places.flatMap((place) => place[kind].map((model) => ({ place, model }))).filter((s) => !this.retired.has(idOf(s)));
    const rested = known.filter((s) => !this.breaker(s).resting);
    return rested.length ? rested : known;
  }

  private count(o: AskOptions, model: string, u: Tokens | undefined): void {
    const kind = model === this.ai.bedrockLiveModel ? 'live' : 'llm';
    this.usage.add(o.payer, `${kind}_in`, u?.prompt_tokens ?? 0);
    this.usage.add(o.payer, `${kind}_out`, u?.completion_tokens ?? 0);
  }
  /**
   * Most replies are begun before the student has certainly finished, and more
   * than half are thrown away again. They cost money all the same.
   */
  private countUnfinished(o: AskOptions, model: string, asked: number, written = 0): void {
    this.count(o, model, { prompt_tokens: Math.round(asked / LETTERS), completion_tokens: Math.round(written / LETTERS) });
  }

  // Someone is waiting ---------------------------------------------------------

  async *stream(system: string, user: string, o: AskOptions = {}): AsyncGenerator<string, void> {
    if (!this.ready) throw new ModelError('No model provider is configured.', false);
    if (this.usage.over(OVERRUN)) throw new ModelError(SPENT, false);
    const stuck = new AbortController();
    let watch: NodeJS.Timeout | undefined;
    const moving = () => {
      clearTimeout(watch);
      watch = setTimeout(() => stuck.abort(new Error('The model stopped part way.')), LIVE.stall);
    };
    try {
      const { first, rest } = await this.race(system, user, o, AbortSignal.any([deadline(o.timeoutMs ?? 20_000, o.signal), stuck.signal]));
      moving();
      yield first;
      if (!rest) return;
      for await (const text of rest) {
        moving();
        yield text;
      }
    } catch (err) {
      if (!o.signal?.aborted) this.tell(PLACE, `A live reply failed: ${(err as Error).message}`);
      throw asModelError(err);
    } finally {
      clearTimeout(watch);
    }
  }

  /** The reply of whichever model begins first. */
  private race(system: string, user: string, o: AskOptions, signal: AbortSignal) {
    const asks: Array<(stop: AbortSignal) => Promise<{ first: string; rest: AsyncGenerator<string, void> | null }>> = [];
    for (const seat of this.usable('live')) {
      asks.push(async (stop) => {
        const began = performance.now();
        try {
          const rest = this.words(await this.send(seat, system, user, o, { stream: true, wait: 1_500, signal: stop }), seat.model, o, system.length + user.length);
          const r = await rest.next();
          if (r.done) throw new ModelError('The model returned nothing.');
          this.breaker(seat).worked();
          return { first: r.value, rest };
        } catch (err) {
          // Not when the student simply went on speaking, or when another was quicker before this one had a fair chance.
          // A timer may ring a moment early, so not to the millisecond.
          const slow = performance.now() - began >= LIVE.hedge * 0.9;
          if (!o.signal?.aborted && !(err instanceof Refusal) && (slow || !stop.aborted)) this.missed(seat);
          throw err;
        }
      });
    }
    if (this.ai.geminiKey) {
      asks.push(async (stop) => {
        const first = await this.gemini(system, user, o, false, stop);
        if (!first) throw new ModelError('The model returned nothing.');
        return { first, rest: null };
      });
    }
    return quickest(asks, { waitMs: LIVE.hedge, limitMs: LIVE.firstWords, signal });
  }

  private missed(seat: Seat): void {
    if (this.breaker(seat).missed()) this.tell(PLACE, `${seat.model} failed or was too slow twice in a row, so other models answer first for a moment.`);
  }

  /** The words of a streamed reply, as they come. `asked` is the length of the request. */
  private async *words(res: Response, model: string, o: AskOptions, asked: number): AsyncGenerator<string, void> {
    let buffer = '';
    let written = 0;
    let used: Tokens | undefined;
    const heard = new Aloud();
    const decoder = new TextDecoder();
    try {
      for await (const chunk of res.body!) {
        buffer += decoder.decode(chunk as Uint8Array, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const l = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!l.startsWith('data:') || l.endsWith('[DONE]')) continue;
          let j: { choices?: Array<{ delta?: { content?: string } }>; usage?: Tokens; error?: { message?: string } };
          try {
            j = JSON.parse(l.slice(5)) as typeof j;
          } catch {
            continue;
          }
          if (j.error) throw new ModelError('The model stopped part way.');
          used = j.usage ?? used;
          const text = j.choices?.[0]?.delta?.content;
          if (!text) continue;
          written += text.length;
          const said = heard.push(text);
          if (said) yield said;
        }
      }
    } finally {
      if (used) this.count(o, model, used);
      else this.countUnfinished(o, model, asked, written);
    }
  }

  // The providers ----------------------------------------------------------------

  /** One model, once. */
  private async send(
    seat: Seat, system: string, user: string, o: AskOptions, how: { stream?: boolean; json?: boolean; wait: number; signal: AbortSignal },
  ): Promise<Response> {
    const { place, model } = seat;
    if (!(await this.gate.enter(place.id, how.wait))) {
      this.tell(ACCOUNT, `The most requests a minute that the settings allow (${place.limit}) was reached.`);
      throw new Refusal('The model is at its request limit.', 0, true);
    }
    this.lastUsed = Date.now();
    // OpenAI's models think before they answer, and thinking counts against the limit. Of models elsewhere nobody knows.
    const thinks = /gpt-(oss|\d)/i.test(model);
    const request = {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      // Its closed models take no temperature.
      ...(/gpt-\d/i.test(model) ? {} : { temperature: o.temperature ?? 0.4 }),
      max_completion_tokens: (o.maxTokens ?? 400) + (thinks ? 768 : 0),
      ...(how.stream ? { stream: true } : {}),
    };
    const wishes = {
      ...(thinks ? { reasoning_effort: 'low' } : /qwen/i.test(model) ? { reasoning_effort: 'none' } : {}),
      ...(how.stream ? { stream_options: { include_usage: true } } : {}),
      ...(how.json ? { response_format: { type: 'json_object' } } : {}),
    };
    const ask = (full: boolean) =>
      post(place, full ? { ...request, ...wishes } : request, how.signal).catch((err: unknown) => {
        if (how.signal.aborted) this.countUnfinished(o, model, system.length + user.length);
        // Signing failed: there are no credentials, or they have run out.
        else if (meaning(err) === 'refused') {
          this.tell(ACCOUNT, place.check);
          throw new Refusal(`${place.name} refused us.`, 0, true);
        }
        throw err;
      });
    const id = idOf(seat);
    const full = !this.plain.has(id);
    let res = await ask(full);
    if (res.status === 400 && full) {
      // Perhaps it does not know one of the wishes. The prompts say what they want in words as well.
      const bare = await ask(false);
      if (bare.ok) this.plain.add(id);
      await (bare.ok ? res : bare).body?.cancel();
      if (bare.ok) res = bare;
    }
    if (res.ok) return res;
    const why = await res.text().catch(() => '');
    const gone = GONE.test(why);
    // A wrong key and a model that this account may not use can look the same.
    if (res.status === 401 || (res.status === 403 && !(place.id === 'bedrock' && gone))) {
      this.tell(ACCOUNT, place.id === 'bedrock' ? place.check : `${place.name} refused the key${res.status === 403 ? `, or does not let this account use ${model}` : ''}. ${place.check}`);
      throw new Refusal(`${place.name} refused us.`, 0, true);
    }
    const after = Number(res.headers.get('retry-after')) || 0;
    if (res.status === 429) {
      this.breaker(seat).rest(Math.min(60, Math.max(1, after)) * 1000);
      this.tell(ACCOUNT, `${model} ${DAILY.test(why) ? `has used up what the ${place.name} account allows in a day` : 'was at its limit'}. Raise the limits of the ${place.name} account: until then replies are slower, or come without a remark on the answer.`);
    } else if ([400, 403, 404].includes(res.status) && gone) {
      this.retired.add(id);
      this.tell(ACCOUNT, `${place.name} no longer offers ${model}, or not to this account. Choose another in the settings.`);
    } else {
      this.log.warn({ model, status: res.status, code: /"code":"([^"]+)"/.exec(why)?.[1] }, 'model request failed');
      this.missed(seat);
    }
    throw new Refusal(`${place.name} failed (${model}: ${res.status}).`, after);
  }

  /** The first model that accepts the request, one after another. */
  private async anyone(system: string, user: string, o: AskOptions, signal: AbortSignal): Promise<{ res: Response; seat: Seat }> {
    let last = new Refusal('No model is available.');
    for (let round = 0; round < (o.patient ? 3 : 1); round++) {
      let rest = 2;
      const closed = new Set<Place>();
      for (const seat of this.usable('calm')) {
        if (closed.has(seat.place)) continue;
        try {
          return { res: await this.send(seat, system, user, o, { json: true, wait: o.patient ? 60_000 : 6_000, signal }), seat };
        } catch (err) {
          if (!(err instanceof Refusal)) throw err;
          if (err.final) closed.add(seat.place);
          last = err;
          rest = Math.max(rest, err.after);
        }
      }
      // Nobody will open the door by waiting.
      if (closed.size === this.places.length) break;
      if (o.patient) await new Promise((r) => setTimeout(r, Math.min(45, rest) * 1000));
    }
    throw last;
  }

  private async gemini(system: string, user: string, o: AskOptions, json: boolean, signal: AbortSignal): Promise<string> {
    if (!(await this.gate.enter('gemini'))) throw new ModelError('The second model is at its request limit.');
    const res = await aiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.ai.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.ai.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        // Its newer models take no temperature.
        generationConfig: { maxOutputTokens: (o.maxTokens ?? 400) + 768, ...(json ? { responseMimeType: 'application/json' } : {}) },
      }),
      signal,
    });
    if (!res.ok) {
      await res.text().catch(() => '');
      this.tell(PLACE, `Gemini, the last resort, answered with an error (${res.status}).`);
      throw new ModelError(`Gemini failed (${res.status}).`, res.status === 429 || res.status >= 500);
    }
    const j = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
    this.count(o, this.ai.geminiModel, { prompt_tokens: j.usageMetadata?.promptTokenCount, completion_tokens: j.usageMetadata?.candidatesTokenCount });
    return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
  }

  // Nobody is waiting ------------------------------------------------------------

  private async whole(system: string, user: string, o: AskOptions): Promise<{ text: string; provider: string; model: string }> {
    if (this.usage.over(OVERRUN)) throw new ModelError(SPENT);
    const ms = o.timeoutMs ?? 30_000;
    if (this.places.length) {
      try {
        const { res, seat } = await this.anyone(system, user, o, deadline(o.patient ? ms * 3 : ms, o.signal));
        const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: Tokens };
        this.count(o, seat.model, j.usage);
        const text = aloud(j.choices?.[0]?.message?.content ?? '').trim();
        if (text || !this.ai.geminiKey) return { text, provider: seat.place.name, model: seat.model };
      } catch (err) {
        if (o.signal?.aborted || !this.ai.geminiKey) throw asModelError(err);
      }
    }
    if (!this.ai.geminiKey) throw new ModelError('No model provider is configured.', false);
    return { text: await this.gemini(system, user, o, true, deadline(ms, o.signal)), provider: 'gemini', model: this.ai.geminiModel };
  }

  async json<T>(system: string, user: string, parse: (raw: unknown) => T | null, o: AskOptions = {}): Promise<{ value: T; provider: string; model: string }> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { text, provider, model } = await this.whole(system, user, { temperature: 0.2, ...o, maxTokens: (o.maxTokens ?? 1_500) * (attempt + 1) });
      const raw = objectIn(text);
      try {
        const value = raw === undefined ? null : parse(raw);
        if (value !== null) return { value, provider, model };
      } catch {
        /* not what was asked for: ask again */
      }
    }
    throw new ModelError('The model did not return a usable answer.');
  }
}
