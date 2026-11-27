/**
 * `npm run check:keys` — live smoke test of every provider key in .env.
 *
 * Makes one tiny request per configured provider and confirms the configured
 * model names exist on the account (retired models are the usual demo-day
 * failure). Prints only pass/fail and model names, never key values.
 */

import { existsSync, readFileSync } from 'node:fs';

function loadEnv() {
  const env = { ...process.env };
  for (const file of ['.env', '.env.local']) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m || line.trim().startsWith('#')) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (env[m[1]] === undefined || env[m[1]] === '') env[m[1]] = v;
    }
  }
  return env;
}

const env = loadEnv();
const results = [];
const pass = (name, detail) => results.push({ ok: true, name, detail });
const failed = (name, detail) => results.push({ ok: false, name, detail });

async function timed(promise, ms = 20_000) {
  return Promise.race([promise, new Promise((_, r) => setTimeout(() => r(new Error('timed out')), ms))]);
}

async function checkGroq() {
  const key = env.GROQ_API_KEY;
  if (!key) return failed('Groq', 'GROQ_API_KEY not set (skipped)');
  const chatModel = env.GROQ_MODEL || env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b';
  const sttModel = env.GROQ_STT_MODEL || 'whisper-large-v3-turbo';
  try {
    const res = await timed(fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key}` } }));
    if (res.status === 401) return failed('Groq', 'key rejected (401)');
    if (!res.ok) return failed('Groq', `models list HTTP ${res.status}`);
    const ids = new Set(((await res.json()).data ?? []).map((m) => m.id));
    if (!ids.has(chatModel)) {
      const suggestions = [...ids].filter((id) => /llama|gpt-oss|qwen|kimi/i.test(id)).slice(0, 6).join(', ');
      failed('Groq chat model', `"${chatModel}" is not available on this account. Set GROQ_MODEL to one of: ${suggestions}`);
    } else {
      const chat = await timed(
        fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: chatModel,
            messages: [{ role: 'user', content: 'Reply with the word ready.' }],
            max_tokens: 400,
            ...(/gpt-oss/.test(chatModel) ? { reasoning_effort: 'low' } : {}),
          }),
        }),
      );
      if (chat.ok) {
        const text = (await chat.json()).choices?.[0]?.message?.content ?? '';
        if (text.trim()) pass('Groq chat', `${chatModel} responded ("${text.trim().slice(0, 30)}")`);
        else failed('Groq chat', `${chatModel} returned an empty answer`);
      }
      else failed('Groq chat', `${chatModel} HTTP ${chat.status}`);
    }
    if (ids.has(sttModel)) pass('Groq Whisper (speech-to-text)', sttModel);
    else failed('Groq Whisper', `"${sttModel}" not on this account; set GROQ_STT_MODEL (on-device Whisper is used otherwise)`);
  } catch (err) {
    failed('Groq', err.message);
  }
}

async function checkGemini() {
  const key = env.GEMINI_API_KEY;
  if (!key) return failed('Gemini', 'GEMINI_API_KEY not set (skipped)');
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
  try {
    const res = await timed(
      fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the word ready.' }] }], generationConfig: { maxOutputTokens: 20 } }),
      }),
    );
    if (res.ok) pass('Gemini', `${model} responded`);
    else if (res.status === 404) failed('Gemini', `model "${model}" not found; set GEMINI_MODEL to a current model`);
    else failed('Gemini', `${model} HTTP ${res.status}`);
  } catch (err) {
    failed('Gemini', err.message);
  }
}

let sarvamWav = null;

async function checkSarvam() {
  const key = env.SARVAM_API_KEY;
  if (!key) return failed('Sarvam', 'SARVAM_API_KEY not set (skipped; browser voice + Whisper are used instead)');
  const ttsModel = env.SARVAM_TTS_MODEL || 'bulbul:v3';
  const speaker = env.SARVAM_TTS_SPEAKER || 'priya';
  try {
    const res = await timed(
      fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Tell me about a project where you used Redis and PostgreSQL.',
          language_code: 'en-IN',
          speaker,
          model: ttsModel,
          speech_sample_rate: 22050,
        }),
      }),
    );
    if (!res.ok) {
      const body = (await res.text()).slice(0, 200);
      return failed('Sarvam TTS', `HTTP ${res.status} for ${ttsModel}/${speaker}: ${body}`);
    }
    const audio = (await res.json()).audios?.[0];
    if (!audio) return failed('Sarvam TTS', 'response had no audio');
    sarvamWav = Buffer.from(audio, 'base64');
    pass('Sarvam TTS', `${ttsModel} / ${speaker} (${Math.round(sarvamWav.length / 1024)} KB audio)`);
  } catch (err) {
    return failed('Sarvam TTS', err.message);
  }

  const sttModel = env.SARVAM_STT_MODEL || 'saaras:v4';
  try {
    const form = new FormData();
    form.append('file', new Blob([sarvamWav], { type: 'audio/wav' }), 'probe.wav');
    form.append('model', sttModel);
    if (/^saaras/.test(sttModel)) form.append('mode', 'transcribe');
    form.append('language_code', 'en-IN');
    const res = await timed(fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': key }, body: form }));
    if (!res.ok) return failed('Sarvam STT', `HTTP ${res.status} for ${sttModel}: ${(await res.text()).slice(0, 200)}`);
    const transcript = (await res.json()).transcript ?? '';
    if (/redis/i.test(transcript)) pass('Sarvam STT (round trip)', `${sttModel} heard: "${transcript.slice(0, 70)}"`);
    else failed('Sarvam STT (round trip)', `${sttModel} heard: "${transcript.slice(0, 70)}"`);
  } catch (err) {
    failed('Sarvam STT', err.message);
  }
}

async function checkGroqWhisperRoundTrip() {
  if (!env.GROQ_API_KEY || !sarvamWav) return;
  try {
    const form = new FormData();
    form.append('file', new Blob([sarvamWav], { type: 'audio/wav' }), 'probe.wav');
    form.append('model', env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
    form.append('language', 'en');
    const res = await timed(
      fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: form,
      }),
    );
    if (!res.ok) return failed('Groq Whisper (round trip)', `HTTP ${res.status}`);
    const text = (await res.json()).text ?? '';
    if (/redis/i.test(text)) pass('Groq Whisper (round trip)', `heard: "${text.trim().slice(0, 70)}"`);
    else failed('Groq Whisper (round trip)', `heard: "${text.trim().slice(0, 70)}"`);
  } catch (err) {
    failed('Groq Whisper (round trip)', err.message);
  }
}

await Promise.all([checkGroq(), checkGemini(), checkSarvam()]);
await checkGroqWhisperRoundTrip();

const anyModel = results.some((r) => r.ok && /Groq chat|Gemini/.test(r.name));
for (const r of results) console.log(`${r.ok ? '  OK ' : ' --  '} ${r.name}: ${r.detail}`);
console.log(
  anyModel
    ? '\nAt least one interview model works — the full AI interview is live.'
    : '\nNo working interview model yet. The app still runs, but questions come from a scripted backup set.',
);
process.exit(anyModel ? 0 : 1);
