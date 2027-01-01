/** Sarvam Bulbul TTS (Indian bilingual voices) and Saaras STT (English + Hindi/Hinglish) unit tests. */

import type { FastifyBaseLogger } from 'fastify';
import type { SarvamAIClient } from 'sarvamai';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Gate } from '../ai/gate.js';
import type { AiConfig } from '../config.js';
import type { Usage } from '../lib/usage.js';
import type { Panelist } from '../../shared/panel.js';
import { HEAR_RATE, PATIENCE } from './speech.js';
import { SarvamSpeech, ttsLanguageFor } from './sarvam.js';

interface StubState {
  ttsMode: 'good' | 'refused' | 'full' | 'broken' | 'riff';
  brokenSpeakers: string[];
  rtMode: 'good' | 'fail' | 'refused' | 'hindi';
  restMode: 'good' | 'fail';
  ttsCalls: Array<{ text: string; speaker: string; language_code: string; pace: number; model: string }>;
  rtCalls: number;
  restCalls: number;
}

const state: StubState = {
  ttsMode: 'good',
  brokenSpeakers: [],
  rtMode: 'good',
  restMode: 'good',
  ttsCalls: [],
  rtCalls: 0,
  restCalls: 0,
};

function makeStubClient(): SarvamAIClient {
  return {
    textToSpeech: {
      convertStream: async (req: { text: string; speaker: string; language_code: string; pace: number; model: string }) => {
        state.ttsCalls.push({ text: req.text, speaker: req.speaker, language_code: req.language_code, pace: req.pace, model: req.model });
        if (state.ttsMode === 'refused') throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
        if (state.ttsMode === 'full') throw Object.assign(new Error('Too Many Requests'), { statusCode: 429 });
        if (state.ttsMode === 'broken' || state.brokenSpeakers.includes(req.speaker)) throw new Error('speaker failed');
        return {
          stream: () => new ReadableStream<Uint8Array>({
            start(controller) {
              if (state.ttsMode === 'riff') {
                const header = Buffer.alloc(44);
                header.write('RIFF', 0);
                header.write('WAVE', 8);
                header.write('data', 36);
                controller.enqueue(Buffer.concat([header, Buffer.alloc(160, 7)]));
              } else {
                // Deliberately split on an odd byte boundary to verify even 16-bit alignment.
                controller.enqueue(Buffer.alloc(321, 1));
                controller.enqueue(Buffer.alloc(319, 2));
              }
              controller.close();
            },
          }),
        };
      },
    },
    speechToTextRealtimeStreaming: {
      connect: async () => {
        state.rtCalls += 1;
        if (state.rtMode === 'refused') throw Object.assign(new Error('Unauthorized'), { statusCode: 401 });
        if (state.rtMode === 'fail') throw new Error('ws unavailable');
        const handlers = new Map<string, (arg?: unknown) => void>();
        return {
          on: (ev: string, fn: (arg?: unknown) => void) => handlers.set(ev, fn),
          waitForOpen: async () => undefined,
          sendRealtimeSpeechStart: () => undefined,
          sendRealtimeAudioInput: () => {
            handlers.get('message')?.({
              event: 'transcript.partial',
              utterance_idx: 0,
              text: state.rtMode === 'hindi' ? 'जहाज नदी के पानी में' : 'solas and marpole',
            });
          },
          sendRealtimeSpeechEnd: () => {
            setTimeout(() => {
              handlers.get('message')?.({
                event: 'transcript.final',
                utterance_idx: 0,
                text: state.rtMode === 'hindi' ? 'जहाज नदी के पानी में ज्यादा डूबता है।' : 'Solas and marpole protect safety at sea.',
                language: state.rtMode === 'hindi' ? 'hi-IN' : 'en-IN',
              });
            }, 5);
          },
          close: () => undefined,
        };
      },
    },
    speechToText: {
      transcribe: async () => {
        state.restCalls += 1;
        if (state.restMode === 'fail') throw new Error('rest failed');
        return { transcript: 'Marpol prevents marine pollution.' };
      },
    },
  } as unknown as SarvamAIClient;
}

const usual = { ...PATIENCE };
beforeEach(() => {
  Object.assign(state, { ttsMode: 'good', brokenSpeakers: [], rtMode: 'good', restMode: 'good', ttsCalls: [], rtCalls: 0, restCalls: 0 });
  Object.assign(PATIENCE, { firstSound: 80, nextSound: 80, lastWords: 80, again: 80, account: 150, service: 150, manner: 120, person: 200 });
});
afterAll(() => Object.assign(PATIENCE, usual));

function open(over: Partial<AiConfig> = {}) {
  const told: string[] = [];
  const used: Array<[string, number]> = [];
  const log = { warn: () => undefined } as unknown as FastifyBaseLogger;
  const usage = { add: (_: unknown, what: string, n: number) => used.push([what, n]), over: () => false } as unknown as Usage;
  const ai = {
    sarvamKey: 'sk_test_key',
    sarvamTtsModel: 'bulbul:v4-flash',
    sarvamSttModel: 'saaras:v4',
    sarvamVoices: { hr: 'simran_enhi_companion', captain: 'shubh_enhi_banking', chief: 'shalini_enhi_customer' },
    rpm: { bedrock: 0, other: 0, gemini: 0, polly: 0, transcribe: 0, sarvam: 0 },
    ...over,
  } as AiConfig;
  const speech = new SarvamSpeech(ai, new Gate(ai.rpm), usage, log, (_, m) => told.push(m), () => makeStubClient());
  const say = async (text: string, by?: Panelist, pace?: number) => {
    const out: Buffer[] = [];
    for await (const b of speech.say(text, { by, manner: pace ? { pace, life: 0.5 } : undefined })) out.push(b);
    return Buffer.concat(out);
  };
  return { speech, say, told, used };
}

describe('SarvamSpeech', () => {
  it('uses distinct Indian bilingual voices per panelist and auto-selects Hindi vs English TTS', async () => {
    const a = open();
    expect(ttsLanguageFor('Why does a ship float?')).toBe('en-IN');
    expect(ttsLanguageFor('जहाज क्यों तैरता है?')).toBe('hi-IN');

    const en = await a.say('Good morning.', 'hr', 0.92);
    const cap = await a.say('Check the oxygen meter first.', 'captain');
    const hi = await a.say('नमस्ते, अपना परिचय दीजिए।', 'chief');

    expect(en.length).toBe(640);
    expect(cap.length).toBe(640);
    expect(hi.length).toBe(640);
    expect(a.speech.voiceId('hr')).toBe('sarvam/bulbul:v4-flash/simran_enhi_companion/24000');
    expect(a.speech.voiceId('captain')).toBe('sarvam/bulbul:v4-flash/shubh_enhi_banking/24000');
    expect(a.speech.voiceId('chief')).toBe('sarvam/bulbul:v4-flash/shalini_enhi_customer/24000');
    expect(state.ttsCalls).toEqual([
      { text: 'Good morning.', speaker: 'simran_enhi_companion', language_code: 'en-IN', pace: 0.92, model: 'bulbul:v4-flash' },
      { text: 'Check the oxygen meter first.', speaker: 'shubh_enhi_banking', language_code: 'en-IN', pace: 1, model: 'bulbul:v4-flash' },
      { text: 'नमस्ते, अपना परिचय दीजिए।', speaker: 'shalini_enhi_customer', language_code: 'hi-IN', pace: 1, model: 'bulbul:v4-flash' },
    ]);
  });

  it('strips an unexpected WAV header and falls back to Aria if a panelist speaker fails', async () => {
    const a = open();
    state.ttsMode = 'riff';
    expect((await a.say('Test')).length).toBe(160);

    state.ttsMode = 'good';
    state.brokenSpeakers = ['shubh_enhi_banking'];
    const pcm = await a.say('State the rule.', 'captain');
    expect(pcm.length).toBe(640);
    expect(state.ttsCalls.slice(-2).map((c) => c.speaker)).toEqual(['shubh_enhi_banking', 'simran_enhi_companion']);
    expect(a.speech.voiceId('captain')).toBe(a.speech.voiceId('hr'));
  });

  it('transcribes English and Hindi via realtime streaming with maritime term normalisation', async () => {
    const a = open();
    const partials: string[] = [];
    const h = a.speech.hear({ onPartial: (t) => partials.push(t) });
    h.push(Buffer.alloc(HEAR_RATE * 2));
    const text = await h.end();
    expect(text).toBe('SOLAS and MARPOL protect safety at sea.');
    expect(partials.some((p) => p.includes('SOLAS'))).toBe(true);
    expect(state.rtCalls).toBe(1);
    expect(state.restCalls).toBe(0);

    state.rtMode = 'hindi';
    const h2 = a.speech.hear({});
    h2.push(Buffer.alloc(HEAR_RATE * 2));
    expect(await h2.end()).toBe('जहाज नदी के पानी में ज्यादा डूबता है।');
  });

  it('falls back to Sarvam REST STT when realtime streaming fails', async () => {
    const a = open();
    state.rtMode = 'fail';
    const h = a.speech.hear({});
    h.push(Buffer.alloc(HEAR_RATE * 2));
    expect(await h.end()).toBe('MARPOL prevents marine pollution.');
    expect(state.rtCalls).toBe(1);
    expect(state.restCalls).toBe(1);
  });

  it('ignores sub-0.3s clicks without calling Sarvam STT', async () => {
    const a = open();
    const h = a.speech.hear({});
    h.push(Buffer.alloc(1_000));
    expect(await h.end()).toBe('');
    expect(state.rtCalls).toBe(0);
    expect(state.restCalls).toBe(0);
  });
});
