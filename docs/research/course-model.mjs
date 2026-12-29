#!/usr/bin/env node
/**
 * What the 13-week course costs and what it earns. No dependencies.
 * Change the numbers in C, then run: node docs/research/course-model.mjs
 *
 * INR without GST unless it says otherwise. Where each number comes from:
 * [M] measured on the finished platform on 28 December 2026, [P] published price
 * for Sydney, seen on 30 December, [A] assumed: replace it with what the pilot shows.
 */

const C = {
  fx: 92.95, // [P] INR for one USD, open.er-api.com, 27 Dec 2026
  gst: 0.18, // [A] confirm with a chartered accountant

  price: {
    hearing: 0.93, // [P] INR a minute, Amazon Transcribe: 0.01 USD
    speaking: 1.49, // [P] INR for 1,000 letters, Amazon Polly, neural voices: 16 USD a million
    live: { in: 0.1545, out: 0.618 }, // [P] USD for a million tokens, Bedrock gpt-oss-120b, says the short remarks
    marking: { in: 0.1545, out: 0.618 }, // [P] the same model, writes the reports
  },

  /**
   * One session of each kind, held by test students who talk for 25 seconds an
   * answer in drills and 35 in rounds and mocks, with short pauses [A].
   * `heard` seconds, `said` letters, and tokens include the replies that were
   * prepared during a pause and thrown away [M]. `liveOut` has 80 tokens of
   * thinking added to each remark [A]. `markOut` is worked out from
   * real reports, with 500 to 800 tokens of thinking added [A].
   */
  sessions: {
    drill: { label: 'Daily drill', perWeek: 4, questions: 5, minutes: 3.6, heard: 151, said: 345, liveIn: 8354, liveOut: 900, markIn: 1414, markOut: 1300 },
    round: { label: 'Single round', perWeek: 2, questions: 8, minutes: 7.5, heard: 339, said: 591, liveIn: 22673, liveOut: 2200, markIn: 2231, markOut: 1700 },
    mock: { label: 'Full mock, three rounds', perWeek: 1, questions: 13, minutes: 12.4, heard: 556, said: 952, liveIn: 26956, liveOut: 2700, markIn: 3604, markOut: 2500 },
  },
  weeks: 13,
  /** Answers on the practice page: spoken, marked at once, nothing said back. */
  practice: { answers: 26, heard: 40, markIn: 900, markOut: 500 }, // [A] two a week

  /** Every question is recorded once, for everybody. */
  bank: { questions: 400, letters: 61 }, // [A] and [M]

  months: 3,
  fixedMonthly: {
    'Server at AWS in Sydney, t3.small with disk and address': 2420, // [P] 26 USD
    'Domain, storage for backups, monitoring': 1000, // [A] email and storage have free plans that are enough
  },
  paymentFee: 0.02 * 1.18, // [P] Razorpay, with the GST on it, on the whole amount paid. A bank transfer costs nothing
  reserve: 0.15, // [A] on the services and the fixed cost
  people: { start: 16, perMonth: 8, perStudent: 0.5, rate: 400 }, // [A] hours, and INR an hour
  prices: [2000, 2500, 3000],
  students: [40, 100, 200, 300],
  credit: { left: 199.9, server: 26, stop: 120 }, // USD: what AWS shows, what the server takes a month, where it stops by itself
  completion: { 'Low, 30%': 0.3, 'Expected, 60%': 0.6, 'Everyone finishes': 1 }, // [A]
};

const f0 = (n) => Math.round(n).toLocaleString('en-IN');
const f2 = (n) => n.toFixed(2);
const pct = (n) => `${Math.round(n * 100)}%`;
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const out = (title, body) => console.log(`\n## ${title}\n\n${body}`);

const tokens = (p, i, o) => ((i * p.in + o * p.out) / 1e6) * C.fx;
const parts = (s) => ({
  hearing: (s.heard / 60) * C.price.hearing,
  speaking: (s.said / 1000) * C.price.speaking,
  remarks: tokens(C.price.live, s.liveIn, s.liveOut),
  report: tokens(C.price.marking, s.markIn, s.markOut),
});
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

const rows = Object.values(C.sessions).map((s) => ({ ...s, n: s.perWeek * C.weeks, parts: parts(s), cost: sum(parts(s)) }));
const p = C.practice;
const practice = (p.heard / 60) * C.price.hearing + tokens(C.price.marking, p.markIn, p.markOut);
const course = rows.reduce((a, r) => a + r.n * r.cost, 0) + p.answers * practice;
const mocksOnly = rows.reduce((a, r) => a + r.n, 0) * rows.at(-1).cost + p.answers * practice;
const recordings = ((C.bank.questions * C.bank.letters) / 1000) * C.price.speaking;

function earn(students, price, perStudent, withGst) {
  const net = withGst ? price / (1 + C.gst) : price;
  const paid = net * (1 + C.gst);
  const fixed = sum(C.fixedMonthly) * C.months + recordings;
  const people = (C.people.start + C.people.perMonth * C.months + C.people.perStudent * students) * C.people.rate;
  const profit = net * students - (perStudent * students + fixed) * (1 + C.reserve) - paid * students * C.paymentFee - people;
  return { profit, margin: profit / (net * students) };
}
const cell = (r) => `${f0(r.profit)} (${pct(r.margin)})`;
const enough = (price, perStudent, withGst) => {
  for (let n = 1; n < 5000; n++) if (earn(n, price, perStudent, withGst).profit >= 0) return n;
  return 'never';
};

out('One session', table(['Session', 'Hearing', 'Speaking', 'Remarks', 'Report', 'INR each'], rows.map((r) => [r.label, ...Object.values(r.parts).map(f2), f2(r.cost)])));
out('The course', table(['Session', 'Count', 'Questions', 'Minutes', 'INR each', 'INR in all'], [
  ...rows.map((r) => [r.label, r.n, r.n * r.questions, f0(r.n * r.minutes), f2(r.cost), f0(r.n * r.cost)]),
  ['Practice answers', p.answers, p.answers, '', f2(practice), f0(p.answers * practice)],
  ['Total', rows.reduce((a, r) => a + r.n, 0), f0(rows.reduce((a, r) => a + r.n * r.questions, 0)), f0(rows.reduce((a, r) => a + r.n * r.minutes, 0)), '', f0(course)]]));
console.log(`\nMinutes a week: ${f0(rows.reduce((a, r) => a + r.n * r.minutes, 0) / C.weeks)}. Recording ${C.bank.questions} questions once: ${f0(recordings)}. If all sessions were full mocks: ${f0(mocksOnly)} for each student.`);
out('Services for each student', table(['How much of the course is done', 'INR'], Object.entries(C.completion).map(([k, v]) => [k, f0(course * v)])));
for (const withGst of [false, true]) {
  for (const [k, v] of Object.entries(C.completion)) out(`Left over after everything and your own hours. ${k}. Price ${withGst ? 'with GST inside' : 'plus GST'}`, table(['Students', ...C.prices.map(f0)], C.students.map((n) => [n, ...C.prices.map((x) => cell(earn(n, x, course * v, withGst)))])));
}
out('Students needed to cover the cost', table(['', ...C.prices.map(f0)], [
  ['Expected, plus GST', ...C.prices.map((x) => enough(x, course * 0.6, false))],
  ['Everyone finishes, plus GST', ...C.prices.map((x) => enough(x, course, false))],
  ['Everyone finishes, GST inside', ...C.prices.map((x) => enough(x, course, true))]]));
const week = course / C.weeks / C.fx;
const serverWeek = (C.credit.server * 12) / 52;
out(`How far ${C.credit.left} USD of AWS credit go, with everything in it`, table(['Students', 'A week, 60% done', 'Weeks', 'A week, all done', 'Weeks', 'Whole course, all done, USD'], [30, 40, 100, 300].map((n) => {
  const [some, all] = [0.6, 1].map((v) => serverWeek + n * week * v);
  return [n, f2(some), f2(C.credit.left / some), f2(all), f2(C.credit.left / all), f0(all * C.weeks)];
})));
console.log(`\nOne student: ${f2(week)} USD a week, ${f2(week * C.weeks)} for the course. The server stops by itself at ${C.credit.stop} USD of use, so these weeks need that limit raised first.`);
