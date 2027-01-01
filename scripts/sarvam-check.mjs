import { SarvamAIClient } from 'sarvamai';

const apiKey = process.env.SARVAM_API_KEY?.trim();
if (!apiKey) {
  console.error('Missing SARVAM_API_KEY in environment (.env).');
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
const response = await client.chat.completions({
  model: 'sarvam-105b-conversations',
  messages: [{ role: 'user', content: 'Say hello in one short sentence as an Indian merchant navy interviewer.' }],
});

console.log(response.choices?.[0]?.message?.content ?? JSON.stringify(response));
