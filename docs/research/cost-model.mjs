#!/usr/bin/env node
/**
 * NERV load and cost model. Dependency-free. Change INPUTS, then run:
 *   node docs/research/cost-model.mjs            print every table
 *   node docs/research/cost-model.mjs pnl usage  print only the named tables
 *
 * All money is INR excluding GST unless a name says otherwise.
 * Tags: [M] measured, [C] calculated from the code, [P] published price or limit
 * seen 2026-12-28, [A] assumed. Sources are in load-and-costs.md.
 */

export const INPUTS = {
  fx: 92.95, // [P] INR per USD, open.er-api.com, 27 Dec 2026
  gst: 0.18, // [A] confirm with a CA

  // ---- One full interview, three rounds at the default 10 minute setting
  interview: {
    turns: 16, // [C] 6 technical + 5 core + 5 HR
    questionChars: 174, // [C] sample obeying the 15 to 45 word rule
    ttsRequestsPerTurn: 2.17, // [C] takeChunks() run on the sample questions
    answerSec: 40, // [A] billed audio per answer, including silence and padding
    sttRequestsPerTurn: 1.5, // [A] Sarvam REST takes 30 s at most, so long answers need splitting
    speakCharsPerSec: 14, // [A] speech speed, decides audio bytes and turn length
    thinkSec: 11, // [A] thinking time plus model and speech latency
    overheadMin: 3, // [A] round intros, report wait
    llmInTokens: 23161, // [M] o200k tokenizer over the real prompt builder, 16 calls
    llmOutTokensPerTurn: 138, // [A] 38 spoken [M] + 100 hidden reasoning [A]
    reportInTokens: 2871, // [M]
    reportOutTokens: 1400, // [A] 1,000 visible + 400 reasoning
    cachedShare: 0, // [A] share of prompt tokens billed at the cached rate; prefix allows up to 0.70 [C]
    retryUplift: 0.05, // [A] retries, repeats, echo clips
  },
  // ---- One tutor session (10 replies)
  tutor: { llmIn: 9570 /* [M] */, llmOut: 1600 /* [A] */, ttsChars: 2000 /* [A] */, sttSec: 100 /* [A] */ },
  // ---- One resume upload: parse + 3 primed openers + 5% sampled audit
  resume: { llmIn: 8400, llmOut: 1500 }, // [C]/[A]

  prices: {
    llm: 'groq120', // which model the base case bills
    models: { // [P] USD per million tokens
      groq120: { name: 'Groq gpt-oss-120b', in: 0.33, cached: 0.17, out: 0.71 },
      groq20: { name: 'Groq gpt-oss-20b', in: 0.17, cached: 0.085, out: 0.36 },
      gemini: { name: 'Gemini 3.5 Flash-Lite', in: 0.3, cached: 0.3, out: 2.5 },
    },
    ttsPer1k: 3.0, // [P] Sarvam Bulbul v3, pay as you go
    ttsFlashPer1k: 2.0, // [P] Sarvam Bulbul v4 Flash
    sttPerMin: 0.49, // [P] Sarvam speech to text
    whisperUsdPerHour: 0.04, // [P] Groq Whisper large v3 turbo
  },

  avatars: [ // USD per streamed minute [P]
    { name: 'Simli Pro (face only)', usd: 0.0095 },
    { name: 'LiveAvatar LITE (face only), Essential', usd: 0.09 },
    { name: 'LiveAvatar FULL, Business', usd: 0.158 },
    { name: 'Tavus Growth overage', usd: 0.32 },
  ],

  // ---- Measured server cost, then derated
  server: {
    cpuMsPerTurnMeasured: 70, // [M] worst of the paced runs, Ryzen 7 4800H, one Node process
    vpsDerate: 2, // [A] TLS, reverse proxy, database, Redis and a slower shared vCPU
    cpuTarget: 0.5, // [A] never plan above 50% CPU
    ramPerInterviewMB: 4, // [C] 723 MB peak at 300 simultaneous starts, less base, doubled
    ramHeadroom: 0.8, // [A]
    usableMbps: 300, // [A] page says 1 Gbps on a shared port
    netTarget: 0.5, // [A]
    safety: 0.5, // [A] halve the calculated limit until a staging test on the real VPS
    dbKBPerInterview: 40, // [C]/[A] rows and indexes, before compression
    dbKBPerUser: 60, // [A] profile and three parsed resumes
    requestsPerInterview: 91, // [C] 67 turn requests + about 24 others
    evalsPerInterview: 139, // [C] two rate-limit windows on each paid call
    firstVisitMB: 13, // [M] gzipped browser models, face model, main bundle
  },
  vps: { // [P] Hostinger India, excluding GST, 24 month terms
    kvm1: { vcpu: 1, ram: 4, disk: 50, tb: 4, intro: 599, renew: 999, fixedCores: 0.25 },
    kvm2: { vcpu: 2, ram: 8, disk: 100, tb: 8, intro: 799, renew: 1199, fixedCores: 0.25 },
    kvm4: { vcpu: 4, ram: 16, disk: 200, tb: 16, intro: 1099, renew: 2399, fixedCores: 0.35 },
    kvm8: { vcpu: 8, ram: 32, disk: 400, tb: 32, intro: 2199, renew: 4399, fixedCores: 0.5 },
  },
  baseRamGB: 3.5, // [A] OS, Postgres, Redis, worker, proxy, Node base

  limits: { // [P] per account
    sarvam: [
      { name: 'Pay as you go', rpm: 150, fee: 0 },
      { name: 'Pro', rpm: 200, fee: 9999 },
      { name: 'Growth', rpm: 1000, fee: 49999 },
      { name: 'Business', rpm: 4000, fee: 199999 },
    ],
    groqDevTpm: 250000,
    groqDevRpm: 1000,
    groqFree: { rpm: 10, rpd: 100, tpm: 8000, tpd: 200000 },
  },

  // ---- Demand by registered users [A]
  demand: {
    interviewsPerRegisteredPerMonth: 2, // 50% active x 4 each
    tutorPerInterview: 0.5,
    activeDaysPerMonth: 25,
    dailyActiveShare: 0.08,
    peakDayFactor: 1.5,
    peakHourShare: 0.15,
    uploadsPerRegisteredPerMonth: 0.3,
    scales: [
      { users: 100, classBatch: 100, vps: { kvm2: 1 } },
      { users: 1000, classBatch: 300, vps: { kvm4: 2, kvm2: 1 } },
      { users: 10000, classBatch: 1000, vps: { kvm4: 5, kvm8: 1, kvm2: 1 } },
      { users: 50000, classBatch: 3000, vps: { kvm4: 15, kvm8: 2 } },
    ],
  },

  // ---- Commercials
  usage: { // per student over the whole course [A]
    light: { interviews: 3, tutor: 1, uploads: 1 },
    expected: { interviews: 8, tutor: 4, uploads: 2 },
    heavy: { interviews: 20, tutor: 10, uploads: 3 },
  },
  courseMonths: 3, // [A] billing period was not stated
  fixedMonthly: { // [A] unless noted
    'VPS KVM 4 at renewal price': 2399, // [P]
    'Staging VPS KVM 1 at renewal price': 999, // [P]
    'Hosted Postgres (Supabase Pro, 25 USD)': 2324, // [P]
    'Email (Resend Pro, 20 USD)': 1859, // [P]
    'Domain, off-site backup, monitoring': 1000,
  },
  paymentFee: 0.02, // [P] Razorpay standard, plus GST, charged on the full amount paid
  contingency: 0.15, // [A] on provider and fixed cost
  people: { onboardingHours: 16, hoursPerMonth: 8, hoursPerStudent: 0.25, ratePerHour: 400 }, // [A]
  students: [100, 200, 300],
  prices_inr: [1000, 1500],
  pilot: { students: 40, interviews: 3, tutor: 1, uploads: 1, vpsMonth: 2099 /* [P] list price of KVM 2 */, peopleHours: 30 },
};

// ---------------------------------------------------------------------------
const clone = (o) => JSON.parse(JSON.stringify(o));
const f0 = (n) => Math.round(n).toLocaleString('en-IN');
const f1 = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const f2 = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n) => `${Math.round(n * 100)}%`;
const md = (head, rows) =>
  [`| ${head.join(' | ')} |`, `| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

function llmCost(I, inTok, outTok, cached = 0) {
  const m = I.prices.models[I.prices.llm];
  return ((inTok * (1 - cached) * m.in + inTok * cached * m.cached + outTok * m.out) / 1e6) * I.fx;
}
export function unit(I = INPUTS) {
  const v = I.interview;
  const up = 1 + v.retryUplift;
  const lines = {
    tts: ((v.turns * v.questionChars) / 1000) * I.prices.ttsPer1k * up,
    stt: ((v.turns * v.answerSec) / 60) * I.prices.sttPerMin * up,
    llmTurns: llmCost(I, v.llmInTokens, v.turns * v.llmOutTokensPerTurn, v.cachedShare) * up,
    report: llmCost(I, v.reportInTokens, v.reportOutTokens) * up,
  };
  const interview = Object.values(lines).reduce((a, b) => a + b, 0);
  const t = I.tutor;
  const tutor = (llmCost(I, t.llmIn, t.llmOut) + (t.ttsChars / 1000) * I.prices.ttsPer1k + (t.sttSec / 60) * I.prices.sttPerMin) * up;
  const resume = llmCost(I, I.resume.llmIn, I.resume.llmOut) * up;
  const turnSec = v.questionChars / v.speakCharsPerSec + v.answerSec + v.thinkSec;
  const minutes = (v.turns * turnSec) / 60 + v.overheadMin;
  return { lines, interview, tutor, resume, turnSec, minutes };
}
export const perStudent = (I, u) => {
  const c = unit(I);
  return u.interviews * c.interview + u.tutor * c.tutor + u.uploads * c.resume;
};
export function pnl(I, students, price, { inclusive = false, usage = I.usage.expected, months = I.courseMonths } = {}) {
  const net = inclusive ? price / (1 + I.gst) : price;
  const paid = inclusive ? price : price * (1 + I.gst);
  const revenue = net * students;
  const provider = perStudent(I, usage) * students;
  const fixed = Object.values(I.fixedMonthly).reduce((a, b) => a + b, 0) * months;
  const fee = paid * students * I.paymentFee; // GST on the fee is assumed creditable
  const contingency = (provider + fixed) * I.contingency;
  const gross = revenue - provider - fixed - fee - contingency;
  const p = I.people;
  const people = (p.onboardingHours + p.hoursPerMonth * months + p.hoursPerStudent * students) * p.ratePerHour;
  return { revenue, provider, fixed, fee, contingency, gross, people, net: gross - people };
}
function breakEven(I, price, inclusive, withPeople) {
  for (let n = 1; n < 5000; n++) {
    const r = pnl(I, n, price, { inclusive });
    if ((withPeople ? r.net : r.gross) >= 0) return n;
  }
  return Infinity;
}
export function traffic(I = INPUTS) {
  const v = I.interview;
  const up64 = (v.answerSec * 32000 * 4) / 3 / 1e6; // MB, 16 kHz 16-bit WAV as base64
  const upRaw = (v.answerSec * 32000) / 1e6;
  const down = ((v.questionChars / v.speakCharsPerSec) * 44100 * 4) / 3 / 1e6;
  return { inMB: v.turns * (up64 + down), outMB: v.turns * (upRaw + down), turnOut: upRaw + down, turnIn: up64 + down };
}
export function perConcurrent(I = INPUTS) {
  const u = unit(I);
  const v = I.interview;
  const t = traffic(I);
  const tpm = 60 / u.turnSec;
  const s = I.server;
  return {
    turnsPerMin: tpm,
    ttsRpm: v.ttsRequestsPerTurn * tpm,
    sttRpm: v.sttRequestsPerTurn * tpm,
    llmRpm: tpm,
    llmTpm: ((v.llmInTokens + v.turns * v.llmOutTokensPerTurn) / v.turns) * tpm,
    rps: ((v.ttsRequestsPerTurn + 2) * tpm) / 60,
    cores: ((s.cpuMsPerTurnMeasured * s.vpsDerate) / 1000 / 60) * tpm,
    inMbps: (t.turnIn * 8 * tpm) / 60,
    outMbps: (t.turnOut * 8 * tpm) / 60,
    ramMB: s.ramPerInterviewMB,
  };
}
export function vpsLimit(I, name) {
  const v = I.vps[name];
  const s = I.server;
  const p = perConcurrent(I);
  const cpu = Math.floor((v.vcpu * s.cpuTarget - v.fixedCores) / p.cores);
  const ram = Math.floor(((v.ram * s.ramHeadroom - I.baseRamGB) * 1024) / p.ramMB);
  const net = Math.floor((s.usableMbps * s.netTarget) / Math.max(p.inMbps, p.outMbps));
  const raw = Math.min(cpu, ram, net);
  const safe = Math.floor((raw * s.safety) / 5) * 5;
  return { cpu, ram, net, raw, safe };
}
const ppl = (mean) => Math.max(1, Math.ceil(mean + 2.33 * Math.sqrt(mean))); // 99th percentile, Poisson
export function meanConcurrent(I, users) {
  const d = I.demand;
  const monthly = users * d.interviewsPerRegisteredPerMonth;
  return (((monthly / d.activeDaysPerMonth) * d.peakDayFactor * d.peakHourShare) * unit(I).minutes) / 60;
}
function registeredFor(I, concurrent) {
  let lo = 0, hi = 1e6;
  while (hi - lo > 100) { const m = (lo + hi) / 2; if (ppl(meanConcurrent(I, m)) <= concurrent) lo = m; else hi = m; }
  return Math.floor(lo / 100) * 100;
}
const sarvamPlan = (I, rpm) => I.limits.sarvam.find((p) => rpm <= p.rpm * 0.8)?.name ?? 'Enterprise';

export function build(I = INPUTS) {
  const T = {};
  const V = {};
  const u = unit(I);
  const v = I.interview;
  const p = perConcurrent(I);
  const tr = traffic(I);
  Object.assign(V, {
    fx: I.fx, interview: f2(u.interview), tutor: f2(u.tutor), resume: f2(u.resume), turnSec: f0(u.turnSec), minutes: f1(u.minutes),
    inMB: f0(tr.inMB), outMB: f0(tr.outMB), ttsRpm1: f2(p.ttsRpm), sttRpm1: f2(p.sttRpm), tpm1: f0(p.llmTpm), cores1: p.cores.toFixed(4),
    outMbps1: f2(p.outMbps), inMbps1: f2(p.inMbps), rps1: p.rps.toFixed(3), chars: f0(v.turns * v.questionChars), sttMin: f1((v.turns * v.answerSec) / 60),
    llmOut: f0(v.turns * v.llmOutTokensPerTurn),
  });

  const row = (n, q, x) => [n, q, f2(x), pct(x / u.interview)];
  T.interview = md(['Line item', 'Quantity', 'INR', 'Share'], [
    row('Speech out (Bulbul v3)', `${V.chars} characters`, u.lines.tts),
    row('Speech in (Sarvam)', `${V.sttMin} min`, u.lines.stt),
    row('Interviewer model', `${f0(v.llmInTokens)} in, ${V.llmOut} out`, u.lines.llmTurns),
    row('Written report', `${f0(v.reportInTokens)} in, ${f0(v.reportOutTokens)} out`, u.lines.report),
    ['**Total, including 5% retries**', `${V.minutes} min session`, `**${V.interview}**`, '100%'],
    ['Tutor session, 10 replies', 'separate', V.tutor, ''],
    ['Resume upload', 'separate', V.resume, ''],
  ]);

  const variant = (mut) => { const J = clone(I); mut(J); return J; };
  const whisper = (J) => { J.prices.sttPerMin = (I.prices.whisperUsdPerHour * I.fx) / 60; };
  const flash = (J) => { J.prices.ttsPer1k = I.prices.ttsFlashPer1k; };
  const vars = [
    ['Base', () => {}],
    ['Bulbul v4 Flash voice', flash],
    ['20% of speech served from cache', (J) => { J.prices.ttsPer1k *= 0.8; }],
    ['Groq Whisper for speech in', whisper],
    ['v4 Flash + Whisper', (J) => { flash(J); whisper(J); }],
    ['Gemini 3.5 Flash-Lite as the model', (J) => { J.prices.llm = 'gemini'; }],
    ['Half of prompt tokens cached', (J) => { J.interview.cachedShare = 0.5; }],
    ['Answers average 60 s', (J) => { J.interview.answerSec = 60; }],
    ['15 minute rounds (25 questions)', (J) => { J.interview.turns = 25; J.interview.llmInTokens = 40442; J.interview.reportInTokens = 3922; }],
    ['5 minute rounds (9 questions)', (J) => { J.interview.turns = 9; J.interview.llmInTokens = 11847; J.interview.reportInTokens = 2108; }],
    ['All provider prices up 50%', (J) => { J.prices.ttsPer1k *= 1.5; J.prices.sttPerMin *= 1.5; for (const m of Object.values(J.prices.models)) { m.in *= 1.5; m.out *= 1.5; m.cached *= 1.5; } }],
  ];
  const sensPrice = 1500, sensN = 200;
  T.sensitivity = md(['Change', 'INR per interview', 'INR per student, expected', `Gross margin, ${sensN} students at ${f0(sensPrice)} + GST`],
    vars.map(([n, m]) => { const J = variant(m); const r = pnl(J, sensN, sensPrice); return [n, f2(unit(J).interview), f0(perStudent(J, J.usage.expected)), pct(r.gross / r.revenue)]; }));

  T.usage = md(['Use over the course', 'Interviews', 'Tutor sessions', 'INR per student'],
    Object.entries(I.usage).map(([k, x]) => [k, x.interviews, x.tutor, f0(perStudent(I, x))]));
  for (const k in I.usage) V[`student_${k}`] = f0(perStudent(I, I.usage[k]));

  T.caps = md(['Every student uses', 'Provider INR per student', 'Gross margin at 1,000 + GST', 'Gross margin at 1,500 + GST'],
    [3, 8, 12, 20, 30].map((n) => { const x = { interviews: n, tutor: n / 2, uploads: 2 }; const a = pnl(I, sensN, 1000, { usage: x }), b = pnl(I, sensN, 1500, { usage: x }); return [`${n} interviews`, f0(perStudent(I, x)), pct(a.gross / a.revenue), pct(b.gross / b.revenue)]; }));

  T.avatar = md(['Vendor', 'USD per minute', 'Extra INR per interview', 'Extra INR per student, expected', 'Share of 1,500'],
    I.avatars.map((a) => { const x = a.usd * I.fx * u.minutes; return [a.name, a.usd, f0(x), f0(x * I.usage.expected.interviews), pct((x * I.usage.expected.interviews) / 1500)]; }));

  // capacity
  const caps = Object.keys(I.vps).filter((k) => k !== 'kvm1');
  T.vps = md(['', ...caps.map((k) => k.toUpperCase().replace('KVM', 'KVM '))], [
    ['vCPU / RAM / disk', ...caps.map((k) => `${I.vps[k].vcpu} / ${I.vps[k].ram} GB / ${I.vps[k].disk} GB`)],
    ['CPU limit, interviews', ...caps.map((k) => f0(vpsLimit(I, k).cpu))],
    ['RAM limit, interviews', ...caps.map((k) => f0(vpsLimit(I, k).ram))],
    ['Network limit, interviews', ...caps.map((k) => f0(vpsLimit(I, k).net))],
    ['**Safe concurrent interviews**', ...caps.map((k) => `**${f0(vpsLimit(I, k).safe)}**`)],
    ['Registered users, normal use', ...caps.map((k) => f0(registeredFor(I, vpsLimit(I, k).safe)))],
    ['INR per month, intro / renewal', ...caps.map((k) => `${f0(I.vps[k].intro)} / ${f0(I.vps[k].renew)}`)],
  ]);
  for (const k of caps) { V[`${k}_safe`] = f0(vpsLimit(I, k).safe); V[`${k}_raw`] = f0(vpsLimit(I, k).raw); V[`${k}_reg`] = f0(registeredFor(I, vpsLimit(I, k).safe)); }

  T.limits = md(['Provider limit', 'Published', 'Concurrent interviews at 80%', 'If one speech request per question'],
    [...I.limits.sarvam.map((l) => [`Sarvam speech out, ${l.name}`, `${f0(l.rpm)} req/min`, f0(Math.floor((l.rpm * 0.8) / p.ttsRpm)), f0(Math.floor((l.rpm * 0.8) / p.turnsPerMin))]),
      ...I.limits.sarvam.map((l) => [`Sarvam speech in, ${l.name}`, `${f0(l.rpm)} req/min`, f0(Math.floor((l.rpm * 0.8) / p.sttRpm)), '']),
      ['Groq Developer, gpt-oss-120b', '250K tokens/min', f0(Math.floor((I.limits.groqDevTpm * 0.8) / p.llmTpm)), ''],
      ['Groq free, gpt-oss-120b', '8K tokens/min', f0(Math.floor((I.limits.groqFree.tpm * 0.8) / p.llmTpm)), '']]);
  I.limits.sarvam.forEach((l, i) => { V[`sarvam${i}`] = f0(Math.floor((l.rpm * 0.8) / p.ttsRpm)); V[`sarvamOne${i}`] = f0(Math.floor((l.rpm * 0.8) / p.turnsPerMin)); });
  I.limits.sarvam.forEach((l, i) => { V[`sarvamStt${i}`] = f0(Math.floor((l.rpm * 0.8) / p.sttRpm)); });
  V.groqDev = f0(Math.floor((I.limits.groqDevTpm * 0.8) / p.llmTpm));
  V.groqFreeInterviews = Math.floor(I.limits.groqFree.rpd / (v.turns + 1));
  V.groqFreeTokInterviews = Math.floor(I.limits.groqFree.tpd / (v.llmInTokens + v.turns * v.llmOutTokensPerTurn + v.reportInTokens + v.reportOutTokens));

  const d = I.demand;
  const S = d.scales.map((s) => {
    const monthly = s.users * d.interviewsPerRegisteredPerMonth;
    const mean = meanConcurrent(I, s.users);
    const peak = ppl(mean);
    const provider = monthly * u.interview + monthly * d.tutorPerInterview * u.tutor + s.users * d.uploadsPerRegisteredPerMonth * u.resume;
    const vps = Object.entries(s.vps).reduce((a, [k, n]) => a + I.vps[k].renew * n, 0);
    return { ...s, monthly, mean, peak, provider, vpsCost: vps };
  });
  const at = (fn) => S.map(fn);
  T.scale = md(['Registered users', ...S.map((s) => f0(s.users))], [
    ['Daily active users', ...at((s) => f0(s.users * d.dailyActiveShare))],
    ['Interviews per month', ...at((s) => f0(s.monthly))],
    ['Peak concurrent, normal use', ...at((s) => f0(s.peak))],
    ['Peak concurrent, class starts together', ...at((s) => f0(s.classBatch))],
    ['Requests/s, normal / class', ...at((s) => `${f1(s.peak * p.rps)} / ${f1(s.classBatch * p.rps)}`)],
    ['Server Mbps in, normal / class', ...at((s) => `${f1(s.peak * p.inMbps)} / ${f0(s.classBatch * p.inMbps)}`)],
    ['Server Mbps out, normal / class', ...at((s) => `${f1(s.peak * p.outMbps)} / ${f0(s.classBatch * p.outMbps)}`)],
    ['App CPU cores busy, normal / class', ...at((s) => `${f2(s.peak * p.cores)} / ${f2(s.classBatch * p.cores)}`)],
    ['App RAM for interviews, class (GB)', ...at((s) => f1((s.classBatch * p.ramMB) / 1024))],
    ['Data moved per month (GB)', ...at((s) => f0((s.monthly * (tr.inMB + tr.outMB)) / 1000))],
    ['Database after 12 months (GB)', ...at((s) => f1((s.monthly * 12 * I.server.dbKBPerInterview + s.users * I.server.dbKBPerUser) / 1e6))],
    ['Model tokens/min, normal / class', ...at((s) => `${f0((s.peak * p.llmTpm) / 1000)}K / ${f0((s.classBatch * p.llmTpm) / 1000)}K`)],
    ['Speech-out requests/min, normal / class', ...at((s) => `${f0(s.peak * p.ttsRpm)} / ${f0(s.classBatch * p.ttsRpm)}`)],
    ['Sarvam plan needed, normal / class', ...at((s) => `${sarvamPlan(I, s.peak * p.ttsRpm)} / ${sarvamPlan(I, s.classBatch * p.ttsRpm)}`)],
    ['Provider cost per month (INR)', ...at((s) => f0(s.provider))],
    ['VPS per month at renewal (INR)', ...at((s) => f0(s.vpsCost))],
    ['Total per registered user per month (INR)', ...at((s) => f1((s.provider + s.vpsCost) / s.users))],
  ]);

  T.perUser = md(['Resource', 'Per concurrent interview', 'Per completed interview', 'Per registered user per month'], [
    ['HTTP requests', `${p.rps.toFixed(3)}/s`, f0(I.server.requestsPerInterview), f0(I.server.requestsPerInterview * d.interviewsPerRegisteredPerMonth)],
    ['App CPU', `${p.cores.toFixed(4)} core`, `${f1((v.turns * I.server.cpuMsPerTurnMeasured * I.server.vpsDerate) / 1000)} s`, `${f1((d.interviewsPerRegisteredPerMonth * v.turns * I.server.cpuMsPerTurnMeasured * I.server.vpsDerate) / 1000)} s`],
    ['App RAM', `${p.ramMB} MB`, 'released', 'none'],
    ['Traffic into server', `${f2(p.inMbps)} Mbps`, `${V.inMB} MB`, `${f0(tr.inMB * d.interviewsPerRegisteredPerMonth)} MB`],
    ['Traffic out of server', `${f2(p.outMbps)} Mbps`, `${V.outMB} MB`, `${f0(tr.outMB * d.interviewsPerRegisteredPerMonth)} MB`],
    ['Database', 'none', `${I.server.dbKBPerInterview} KB`, `${I.server.dbKBPerInterview * d.interviewsPerRegisteredPerMonth} KB`],
    ['Redis script calls', `${f1(p.turnsPerMin * 2 * (v.ttsRequestsPerTurn + 2))}/min`, f0(I.server.evalsPerInterview), f0(I.server.evalsPerInterview * d.interviewsPerRegisteredPerMonth)],
    ['Model tokens', `${V.tpm1}/min`, f0(v.llmInTokens + v.turns * v.llmOutTokensPerTurn + v.reportInTokens + v.reportOutTokens), f0((v.llmInTokens + v.turns * v.llmOutTokensPerTurn + v.reportInTokens + v.reportOutTokens) * d.interviewsPerRegisteredPerMonth)],
  ]);

  // P&L
  const grid = (inclusive) => md(['Students', 'Price', 'Revenue ex GST', 'Provider', 'Fixed', 'Payment fee', 'Contingency', 'Gross profit', 'Gross margin', 'People', 'After people', 'Margin'],
    I.students.flatMap((n) => I.prices_inr.map((pr) => { const r = pnl(I, n, pr, { inclusive }); return [n, f0(pr), f0(r.revenue), f0(r.provider), f0(r.fixed), f0(r.fee), f0(r.contingency), f0(r.gross), pct(r.gross / r.revenue), f0(r.people), f0(r.net), pct(r.net / r.revenue)]; })));
  T.pnlExclusive = grid(false);
  T.pnlInclusive = grid(true);
  T.pnl = md(['Students', '1,000 + GST', '1,000 incl. GST', '1,500 + GST', '1,500 incl. GST'],
    I.students.map((n) => [n, ...[[1000, false], [1000, true], [1500, false], [1500, true]].map(([pr, inc]) => { const r = pnl(I, n, pr, { inclusive: inc }); return `${f0(r.gross)} (${pct(r.gross / r.revenue)}) / ${f0(r.net)} (${pct(r.net / r.revenue)})`; })]));
  T.breakeven = md(['Price', 'Students to cover direct cost', 'Students to cover direct and people cost'],
    [[1000, false], [1000, true], [1500, false], [1500, true]].map(([pr, inc]) => [`${f0(pr)} ${inc ? 'incl. GST' : '+ GST'}`, breakEven(I, pr, inc, false), breakEven(I, pr, inc, true)]));
  V.be1500 = breakEven(I, 1500, false, true); V.be1000 = breakEven(I, 1000, false, true);

  // Sarvam plans hand the monthly fee back as credits, so only unused credit is a cost
  const e = I.usage.expected;
  const speech = (n) => n * (e.interviews * (u.lines.tts + u.lines.stt) + e.tutor * (u.tutor - llmCost(I, I.tutor.llmIn, I.tutor.llmOut) * (1 + v.retryUplift)));
  const plan = (n, fee) => { const r = pnl(I, n, 1500); const spare = Math.max(0, fee - speech(n)); return `${f0(spare)} (${pct((r.net - spare) / r.revenue)})`; };
  T.plans = md(['Students', 'Speech spend over the course', 'Pro for 3 months, unused credit', 'Growth for 1 month, unused credit', 'Growth for 3 months, unused credit'],
    I.students.map((n) => [n, f0(speech(n)), plan(n, 9999 * 3), plan(n, 49999), plan(n, 49999 * 3)]));
  const monthly = (m) => ({ interviews: (e.interviews / I.courseMonths) * m, tutor: (e.tutor / I.courseMonths) * m, uploads: e.uploads });
  T.months = md(['Months active', 'One-off 1,000 + GST', 'One-off 1,500 + GST', '1,000 + GST each month', '1,500 + GST each month'],
    [1, 3, 6, 12].map((m) => [m, ...[[1000, 1], [1500, 1], [1000, m], [1500, m]].map(([pr, k]) => { const r = pnl(I, sensN, pr * k, { usage: monthly(m), months: m }); return `${f0(r.net)} (${pct(r.net / r.revenue)})`; })]));

  const q = I.pilot;
  const pc = perStudent(I, q);
  const pProv = pc * q.students;
  const pCont = (pProv + q.vpsMonth) * I.contingency;
  T.pilot = md(['Pilot line, 40 students for one week', 'INR'], [
    [`Provider use (${q.interviews} interviews, ${q.tutor} tutor session each)`, f0(pProv)],
    ['KVM 2 for one month at list price', f0(q.vpsMonth)],
    ['Contingency', f0(pCont)],
    ['**Direct cost, ex GST**', `**${f0(pProv + q.vpsMonth + pCont)}**`],
    [`People (${q.peopleHours} hours)`, f0(q.peopleHours * I.people.ratePerHour)],
    ['Total with people', f0(pProv + q.vpsMonth + pCont + q.peopleHours * I.people.ratePerHour)],
  ]);
  V.pilotDirect = f0(pProv + q.vpsMonth + pCont); V.pilotTotal = f0(pProv + q.vpsMonth + pCont + q.peopleHours * I.people.ratePerHour);
  V.pilotInterviews = q.students * q.interviews;
  V.fixedMonth = f0(Object.values(I.fixedMonthly).reduce((a, b) => a + b, 0));
  V.pilotFee = f0(9999);
  return { T, V };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const { T, V } = build();
  const want = process.argv.slice(2);
  for (const [k, t] of Object.entries(T)) if (!want.length || want.includes(k)) console.log(`\n## ${k}\n\n${t}`);
  if (!want.length) console.log('\n## values\n\n' + JSON.stringify(V, null, 1));
}
