/**
 * `npm run check:pipeline` — drives the whole interview pipeline through the
 * running app's own API (start `npm run dev` first), the same calls the
 * browser makes:
 *
 *   resume upload → in-process ingestion (pdf.js + LLM structuring) → session
 *   → streamed opening question (time-to-first-token) → follow-up → TTS → STT
 *   round trip → report generation → finalize/save → history → tutor
 *
 * Uses a throwaway local account (`pipeline-check@nerv.local`), so it never
 * touches your demo account's data. Prints timings; exits non-zero on failure.
 */

import { createHash } from 'node:crypto';

const BASE = process.argv[2] || 'http://localhost:5173';
// A real Firebase ID token (PIPELINE_TOKEN) tests the deployed auth path;
// otherwise a throwaway local account is used.
const token =
  process.env.PIPELINE_TOKEN ||
  `local.${Buffer.from(JSON.stringify({ uid: 'local_pipelinecheck01', email: 'pipeline-check@nerv.local' })).toString('base64url')}`;
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

let failures = 0;
const ok = (label, detail = '') => console.log(`  OK   ${label}${detail ? ` — ${detail}` : ''}`);
const bad = (label, detail = '') => {
  failures++;
  console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`);
};
const ms = (t0) => `${Date.now() - t0} ms`;

async function api(path, init = {}) {
  const res = await fetch(BASE + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body, data: body?.data ?? body };
}

function resumePdf() {
  const lines = [
    'Aarav Mehta',
    'Backend Software Engineer',
    'SUMMARY',
    'Backend engineer with 3 years building payment and messaging systems.',
    'SKILLS',
    'Go, Python, PostgreSQL, Redis, Kafka, Docker, Kubernetes, gRPC, AWS',
    'EXPERIENCE',
    'Software Engineer, PhonePe (2022 - Present) - Built a Kafka-based ledger',
    'service in Go processing 5M events a day with exactly-once semantics.',
    'PROJECTS',
    'RateGuard - Distributed rate limiter using Redis and Lua scripts.',
    'EDUCATION',
    'B.Tech in Computer Science, NIT Trichy (2022)',
  ];
  const esc = (t) => t.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = `BT /F1 11 Tf 50 780 Td 15 TL\n${lines.map((l) => `(${esc(l)}) Tj T*`).join('\n')}\nET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function streamQuestion(round, resume, transcript) {
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/interview/next?stream=1`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ round, resume, transcript }),
  });
  if (!res.ok || !res.body) return { error: `HTTP ${res.status}` };
  const decoder = new TextDecoder();
  let buf = '';
  let firstToken = null;
  let complete = null;
  let error = null;
  let text = '';
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const ev = JSON.parse(line.slice(5));
      if (ev.type === 'delta') {
        firstToken ??= Date.now() - t0;
        text += ev.text;
      } else if (ev.type === 'complete') complete = ev;
      else if (ev.type === 'error') error = ev.code;
    }
  }
  return { text: (complete?.text ?? text).trim(), firstToken, total: Date.now() - t0, complete, error };
}

console.log(`Pipeline check against ${BASE}\n`);

// --- server + capabilities -------------------------------------------------
const caps = await api('/api/capabilities').catch(() => null);
if (!caps || caps.status !== 200) {
  console.log('  FAIL server not reachable. Start it with `npm run dev` first.');
  process.exit(1);
}
const c = caps.data;
ok('server', `data=${c.dataBackend}, ingestion=${c.ingestion}, model=${c.model?.provider}/${c.model?.model}, tts=${c.voice?.tts}, stt=${c.voice?.stt}`);
if (!c.interview) bad('interview model', 'no GROQ_API_KEY or GEMINI_API_KEY in .env yet (the server picks up edits automatically)');

// --- resume ingestion --------------------------------------------------------
let resume = null;
{
  const t0 = Date.now();
  const pdf = resumePdf();
  const contentHash = createHash('sha256').update(pdf).digest('hex');
  const up = await api('/api/resume/upload-url', {
    method: 'POST',
    body: JSON.stringify({ contentHash, byteSize: pdf.length, mimeType: 'application/pdf' }),
  });
  if (up.status !== 200) bad('resume upload-url', `HTTP ${up.status}`);
  else {
    if (up.body.signedUrl) await fetch(new URL(up.body.signedUrl, BASE), { method: 'PUT', body: pdf, headers: { 'content-type': 'application/pdf' } });
    const ing = await api('/api/resume/ingest', {
      method: 'POST',
      body: JSON.stringify({ contentHash, storagePath: up.body.storagePath, filename: 'pipeline-check.pdf', byteSize: pdf.length, mimeType: 'application/pdf' }),
    });
    let job = null;
    for (let i = 0; i < 90 && ing.body?.jobId; i++) {
      await new Promise((r) => setTimeout(r, 700));
      job = (await api(`/api/resume/job/${ing.body.jobId}`)).body;
      if (job.status === 'done' || job.status === 'failed') break;
    }
    if (job?.status === 'done' && job.resume) {
      const r = job.resume;
      const modelish = Boolean(r.title) || r.experience.some((e) => /phonepe/i.test(e));
      ok('resume ingestion', `${ms(t0)}; ${r.skills.length} skills, ${r.projects.length} projects, ${r.experience.length} roles; title="${r.title}"`);
      if (!r.title) bad('resume structuring by LLM', 'no title extracted — looks like the heading-only fallback ran (model call failed?)');
      else ok('resume structuring by LLM', modelish ? 'model output present' : '');
    } else bad('resume ingestion', job ? `${job.status}: ${job.error}` : 'no job');
    const cur = await api('/api/resume/current');
    resume = cur.data?.resume ?? null;
    const again = await api('/api/resume/upload-url', {
      method: 'POST',
      body: JSON.stringify({ contentHash, byteSize: pdf.length, mimeType: 'application/pdf' }),
    });
    if (again.status === 200 && again.body.alreadyUploaded === false) ok('source PDF removed after parsing');
    else bad('source PDF removed after parsing', `still stored (HTTP ${again.status})`);
  }
}

// --- session + questions -----------------------------------------------------
const TARGET = {
  experience: '1-3 years',
  targetRole: 'Backend engineer',
  targetCompanyType: 'Product-based',
  focusAreas: ['Backend Development', 'System Design'],
};
{
  const saved = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ candidate: TARGET }) });
  const back = await api('/api/profile');
  if (saved.status === 200 && back.data?.candidate?.targetRole === TARGET.targetRole) ok('candidate profile saved', JSON.stringify(back.data.candidate));
  else bad('candidate profile saved', `HTTP ${saved.status}`);
}

let sessionId = null;
if (resume) {
  const s = await api('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ requestId: crypto.randomUUID(), resumeId: resume.id, durationMinutes: 10, inputMode: 'both' }),
  });
  sessionId = s.data?.session?.id ?? null;
  if (sessionId) ok('session created', sessionId);
  else bad('session created', `HTTP ${s.status}`);
  const snap = sessionId ? (await api(`/api/sessions/${sessionId}`)).data?.session?.candidate : null;
  if (snap?.experience === TARGET.experience) ok('session snapshots the profile', `${snap.experience}, ${snap.targetCompanyType}`);
  else bad('session snapshots the profile', JSON.stringify(snap));
  // The browser sends the resume with the snapshotted target attached.
  if (resume) resume = { ...resume, candidate: snap ?? TARGET };
}

const transcript = [];
for (const [round, answer] of [
  ['technical', 'I used Redis with Lua scripts so the token bucket check and decrement are atomic, which avoided race conditions across instances.'],
  ['core', 'In the Kafka ledger I made consumers idempotent with a dedupe table keyed by event id, committed in the same Postgres transaction.'],
  ['hr', 'When a release broke reconciliation, I owned the rollback, wrote the postmortem and added a canary stage.'],
]) {
  const turns = [];
  const q1 = await streamQuestion(round, resume, turns);
  if (q1.error || !q1.text || !q1.complete?.provider || q1.complete.provider === 'none') {
    bad(`${round}: opening question`, q1.error ? `error ${q1.error}` : 'scripted fallback (model unavailable)');
    continue;
  }
  ok(`${round}: opening question`, `first token ${q1.firstToken} ms, total ${q1.total} ms via ${q1.complete.provider}/${q1.complete.model}`);
  console.log(`         "${q1.text.slice(0, 150)}${q1.text.length > 150 ? '…' : ''}"`);
  turns.push({ role: 'interviewer', text: q1.text }, { role: 'candidate', text: answer });
  const q2 = await streamQuestion(round, resume, turns);
  if (q2.text && !q2.error) {
    ok(`${round}: follow-up`, `first token ${q2.firstToken} ms`);
    console.log(`         "${q2.text.slice(0, 150)}${q2.text.length > 150 ? '…' : ''}"`);
    turns.push({ role: 'interviewer', text: q2.text });
  } else bad(`${round}: follow-up`, q2.error ?? 'empty');
  transcript.push({ round, turns });
}

// --- calibration: same resume, two targets -----------------------------------
if (resume) {
  const junior = await streamQuestion('technical', { ...resume, candidate: { experience: '0-1 years', targetCompanyType: 'Service-based' } }, []);
  const senior = await streamQuestion('technical', { ...resume, candidate: { experience: '10+ years', targetCompanyType: 'Product-based', targetRole: 'Staff engineer' } }, []);
  if (junior.text && senior.text && junior.text !== senior.text) {
    ok('questions follow the stated level');
    console.log(`         0-1 yrs, service : "${junior.text.slice(0, 140)}"`);
    console.log(`         10+ yrs, product : "${senior.text.slice(0, 140)}"`);
  } else bad('questions follow the stated level', junior.error || senior.error || 'identical questions');
}

// --- voice -------------------------------------------------------------------
{
  const t0 = Date.now();
  const tts = await api('/api/tts', { method: 'POST', body: JSON.stringify({ text: 'Walk me through how your rate limiter handles Redis failover.' }) });
  const audio = tts.data?.audio;
  if (audio) {
    ok('text-to-speech', `${ms(t0)}, ${Math.round((audio.length * 3) / 4 / 1024)} KB`);
    const t1 = Date.now();
    const stt = await api('/api/stt', { method: 'POST', body: JSON.stringify({ audio, mimeType: 'audio/wav', languageCode: 'en-IN', keyterms: ['RateGuard', 'rate limiter', 'Redis', 'Kafka', 'Lua'] }) });
    const heard = stt.data?.transcript ?? '';
    if (/rate limit|redis/i.test(heard)) ok('speech-to-text (round trip)', `${ms(t1)}: "${heard.slice(0, 80)}"`);
    else bad('speech-to-text (round trip)', stt.data?.degraded ? 'server STT not configured (browser Whisper would be used)' : `heard "${heard}" (HTTP ${stt.status})`);
  } else if (tts.data?.degraded) {
    console.log('  --   text-to-speech — no SARVAM_API_KEY: the browser voice is used');
  } else bad('text-to-speech', `HTTP ${tts.status} ${JSON.stringify(tts.body).slice(0, 160)} (see the dev server log for Sarvam's reason)`);
}

// --- report ------------------------------------------------------------------
if (sessionId) {
  const byRound = Object.fromEntries(transcript.map((r) => [r.round, r.turns]));
  const t0 = Date.now();
  const sum = await api('/api/summary', {
    method: 'POST',
    body: JSON.stringify({ resume, technical: byRound.technical ?? [], core: byRound.core ?? [], hr: byRound.hr ?? [] }),
  });
  const md = sum.body?.summary ?? '';
  if (md && !sum.body.degraded) ok('AI report', `${ms(t0)}, ${md.length} chars`);
  else bad('AI report', sum.body?.summary?.slice(0, 120) ?? `HTTP ${sum.status}`);

  // Checkpoint each round the way the interview page does: turns without a
  // sequence number, then a pointer move to the next round.
  {
    let revision = (await api(`/api/sessions/${sessionId}`)).data?.session?.revision ?? 0;
    let saved = 0;
    for (const r of transcript) {
      const cp = await api(`/api/sessions/${sessionId}/round`, {
        method: 'PATCH',
        body: JSON.stringify({
          expectedRevision: revision,
          round: r.round,
          appendTurns: r.turns.slice(0, 10).map((t) => ({ turnId: crypto.randomUUID(), role: t.role, text: t.text })),
          elapsedMs: 60_000,
        }),
      });
      if (cp.status !== 200) break;
      revision = cp.data.revision;
      saved += r.turns.slice(0, 10).length;
    }
    const back = (await api(`/api/sessions/${sessionId}`)).data?.session;
    const stored = back ? Object.values(back.rounds).reduce((n, r) => n + r.turns.length, 0) : 0;
    if (saved > 0 && stored === saved) ok('round checkpoints', `${stored} turns saved and read back, revision ${revision}`);
    else bad('round checkpoints', `saved ${saved}, read back ${stored}`);
  }

  const fin = await api(`/api/sessions/${sessionId}/finalize`, {
    method: 'POST',
    body: JSON.stringify({ report: { summaryMarkdown: md, questionsData: { version: 2, rounds: [], totalQuestions: 6 }, metrics: {}, totalDurationMinutes: 3 } }),
  });
  const rep = await api(`/api/reports/${sessionId}`);
  if (fin.status === 200 && rep.data?.report) ok('report saved + readable');
  else bad('report saved + readable', `finalize ${fin.status}, read ${rep.status}`);
  const hist = await api('/api/history?limit=5');
  if ((hist.data?.items ?? []).some((i) => i.session_id === sessionId)) ok('history lists the report');
  else bad('history lists the report');
}

// --- tutor -------------------------------------------------------------------
{
  const t0 = Date.now();
  const tutor = await api('/api/tutor', { method: 'POST', body: JSON.stringify({ message: 'Explain idempotent consumers in one paragraph.', history: [], context: { resumeSkills: ['Kafka'] } }) });
  const text = tutor.data?.text ?? '';
  if (text && !tutor.data.degraded) ok('practice tutor', `${ms(t0)}`);
  else bad('practice tutor', text.slice(0, 120) || `HTTP ${tutor.status}`);
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll pipeline checks passed — ready to demo.');
process.exit(failures ? 1 : 0);
