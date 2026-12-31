/** Company rooms, the form, the sound of answers, second tries, and what was asked in real interviews. */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { housekeeping } from '../jobs/index.js';
import { TIMES } from '../voice/conversation.js';
import { splitPackets } from '../voice/clips.js';
import { COMPANIES } from '../../shared/companies.js';
import { PANEL } from '../../shared/panel.js';
import { LONG_ANSWER, day, interview, makeInstitute, makeWorld, uuid, wait, type LineClient, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
let a: Awaited<ReturnType<typeof makeInstitute>>;
const normal = { ...TIMES };
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
  a = await makeInstitute(w, boss, { name: 'Rooms Academy', students: 2, daily: 10 });
}, 60_000);
afterAll(() => w.close());
beforeEach(async () => {
  w.s.limiter.clear();
  await w.db.run(sql`delete from interviews`);
  await w.db.run(sql`delete from candidate_forms`);
  Object.assign(TIMES, normal);
  w.model.says = '[N] Good.';
  w.model.mark = () => 3;
  w.model.unsafe = () => false;
  w.model.prompts.length = 0;
  for (const l of [w.speech.spoken, w.speech.speakers, w.speech.heard]) l.length = 0;
});
const open: LineClient[] = [];
afterEach(() => open.splice(0).forEach((l) => l.close()));

const FORM = { town: 'Patna, Bihar', hobby: 'cricket', subject: 'physics', weak: 'chemistry', relative: 'my uncle', family: 'My father drives a bus and my mother teaches.' };
const THIN = 'I do not know sir';

describe('a company room', () => {
  it('has three people with voices of their own, and comes back to what was thin', async () => {
    const p = a.students[0]!.person;
    expect((await p.put('/form', { ...FORM, income: '5 lakh' })).body.form).toEqual(FORM);
    const r = await p.post('/interviews', { kind: 'panel', company: 'synergy' });
    expect(r.status).toBe(201);
    const { id, plan, titles } = r.body.interview;
    expect(plan).toMatchObject({ kind: 'panel', company: 'synergy', rounds: [{ round: 'panel', questions: 10 }] });
    expect([...plan.rounds[0].people].sort()).toEqual(['captain', 'chief', 'hr']);
    expect(titles.panel).toBe('Synergy style panel');
    expect(r.text).not.toMatch(/"key"|"question"|uncle/);

    w.model.mark = (x) => (x === 'panel-3' ? 1 : 3);
    const line = await p.line(id);
    open.push(line);
    // Weak on the third and the fifth.
    const { asked, next } = await line.typeRound('panel', (n) => (n === 3 || n === 5 ? THIN : LONG_ANSWER));
    expect(next).toBeNull();
    const back = asked.filter((t) => /another go at (?:one|it)\b/.test(t));
    expect(back).toHaveLength(2);
    expect(asked.length).toBe(12);
    const slots = (await w.db.one<{ slots: Array<{ question: string; by: 'captain' | 'chief' | 'hr'; personal?: boolean }> }>(sql`select plan->'rounds'->'panel'->'slots' as slots from interviews where id = ${id}`))!.slots;
    expect(back[0]!.endsWith(slots[2]!.question)).toBe(true);
    expect(back[1]!.endsWith(slots[4]!.question)).toBe(true);
    const turns = await w.db.many<{ slot: number; purpose: string | null; kind: string }>(sql`select slot, purpose, kind from interview_turns where interview_id = ${id} and role = 'interviewer' order by seq`);
    expect(turns.slice(-2)).toEqual([{ slot: 2, purpose: 'return', kind: 'followup' }, { slot: 4, purpose: 'return', kind: 'followup' }]);

    // Each question is in the voice of whoever asks it, and Aria opens and closes.
    // A question of their own is spoken as it is made, a sentence at a time.
    slots.forEach((s) => expect(w.speech.speakers[w.speech.spoken.findIndex((t) => s.question.startsWith(t))], s.question).toBe(s.by));
    expect(asked[0]).toContain(`with me today are ${PANEL.captain.name} and ${PANEL.chief.name}`);
    const said = line.got.flatMap((m) => (m.t === 'by' ? [m.by] : []));
    expect(new Set(said)).toEqual(new Set(['captain', 'chief', 'hr']));
    // Whoever asked reacts, so the model is that person at that moment.
    const reactions = w.model.prompts.filter((x) => x.system.includes('RULES:'));
    slots.slice(0, 9).forEach((s, i) => expect(reactions[i]!.system).toContain(`"${PANEL[s.by].name}"`));
    expect(reactions[0]!.system).toContain('Synergy');
    expect(reactions[0]!.user).toContain('My father drives a bus');

    // What is about this student is spoken, and never kept as a recording for everybody.
    const personal = slots.filter((s) => s.personal);
    expect(personal.length).toBeGreaterThan(0);
    for (const s of personal) expect(await w.db.one(sql`select 1 as ok from voice_clips where text = ${s.question}`)).toBeNull();
    const kept = slots.find((s) => !s.personal && s.by === 'captain')!;
    expect(await w.db.one(sql`select voice from voice_clips where text = ${kept.question}`)).toEqual({ voice: 'fake/captain' });

    await w.work();
    const report = (await p.get(`/reports/${id}`)).body.report;
    expect(report).toMatchObject({ kind: 'panel', company: 'synergy', rounds: [{ title: 'Synergy style panel', asked: 10, answered: 10 }], weak: 1 });
    expect(report.answers.map((x: { by: string }) => x.by)).toEqual(slots.map((s) => s.by));
    const marker = w.model.prompts.filter((x) => x.user.includes('<answer id=')).at(-1)!.user;
    expect(marker).toContain("THE STUDENT'S FORM");
    expect(marker).toContain('Interviewer (coming back to it at the end of the interview):');
    expect((await p.get('/learn/progress')).body.rounds.map((x: { round: string; marked: number }) => [x.round, x.marked > 0])).toEqual([['technical', true], ['core', true], ['hr', true]]);
  });

  it('tells the page who speaks, in order with the sound', async () => {
    const p = a.students[0]!.person;
    const { id } = (await p.post('/interviews', { kind: 'panel', company: 'msc' })).body.interview;
    const line = await p.line(id);
    open.push(line);
    line.send({ t: 'start', round: 'panel', typed: true });
    const first = await line.until('asked');
    expect(first.by).toBe('hr');
    const slots = (await w.db.one<{ slots: Array<{ by: string; question: string }> }>(sql`select plan->'rounds'->'panel'->'slots' as slots from interviews where id = ${id}`))!.slots;
    const change = slots.findIndex((s, i) => i > 0 && s.by !== slots[i - 1]!.by);
    for (let n = 1; n <= change; n++) {
      const from = line.got.length;
      line.send({ t: 'type', id: uuid(), text: LONG_ANSWER });
      const asked = await line.until('asked', (m) => m.at === n + 1, from);
      expect(asked.by).toBe(slots[n]!.by);
      const by = line.got.slice(from).flatMap((m) => (m.t === 'by' && m.id === asked.id ? [m] : []));
      expect([...new Set(by.map((m) => m.by))]).toEqual([...new Set([slots[n - 1]!.by, slots[n]!.by])]);
      // Where the remark on the last answer ends and the next question begins.
      expect(by.filter((m) => m.opens)).toEqual([expect.objectContaining({ by: slots[n]!.by })]);
      expect(asked.remark).toBe('Good.');
      expect(line.got.slice(from).flatMap((m) => (m.t === 'text' && m.ask ? [m.text.trim()] : []))).toEqual([slots[n]!.question]);
    }
  });

  it('moves on to a room they have not been in, and can be set as work', async () => {
    const [one, two] = a.students as [(typeof a.students)[0], (typeof a.students)[0]];
    const first = await one.person.post('/interviews', { kind: 'panel' });
    expect(first.body.interview.plan.company).toBe(COMPANIES[0]!.id);
    await w.db.run(sql`update interviews set counted_at = now(), status = 'complete'`);
    expect((await one.person.post('/interviews', { kind: 'panel' })).body.interview.plan.company).toBe(COMPANIES[1]!.id);
    expect((await one.person.post('/interviews', { kind: 'panel', company: 'atlantis', replace: true })).status).toBe(404);

    expect((await a.owner.post('/teach/assignments', { type: 'interview', kind: 'panel', company: 'atlantis', dueOn: day(3), batchId: a.batchId })).status).toBe(400);
    const work = (await a.owner.post('/teach/assignments', { type: 'interview', kind: 'panel', company: 'pil', dueOn: day(3), batchId: a.batchId })).body.assignment;
    expect(work).toMatchObject({ kind: 'panel', company: 'pil', title: 'Company room: PIL' });
    const set = await two.person.post('/interviews', { assignmentId: work.id });
    expect(set.body.interview.plan).toMatchObject({ kind: 'panel', company: 'pil' });
  });
});

describe('questions about the student', () => {
  it('are practised only by those whose form fills them, in their own words', async () => {
    const p = a.students[0]!.person;
    const q = (await w.db.one<{ id: string; topic_id: string }>(sql`select id, topic_id from questions where text like '%{hobby}%' limit 1`))!;
    const answer = { attemptId: uuid(), questionId: q.id, answer: LONG_ANSWER };
    expect((await p.post('/practice', answer)).status).toBe(404);
    await p.put('/form', FORM);
    w.model.prompts.length = 0;
    expect((await p.post('/practice', answer)).status).toBe(200);
    expect(w.model.prompts[0]!.user).toContain('cricket');
    expect((await p.get(`/practice/questions/${encodeURIComponent(q.id)}/audio`)).status).toBe(200);
    expect(await w.db.one(sql`select 1 as ok from voice_clips where text like '%cricket%'`)).toBeNull();
    for (let i = 0; i < 12; i++) expect((await p.get(`/practice?topic=${q.topic_id}`)).body.question.text).not.toMatch(/[{}]/);
    // An empty form is no form.
    expect((await p.put('/form', { town: '  ' })).body.form).toEqual({});
    expect(await w.db.one(sql`select 1 as ok from candidate_forms`)).toBeNull();
  });
});

describe('the sound of answers', () => {
  const talk = async (p: Person, kind: string) => {
    const { id, plan, keepSound } = (await p.post('/interviews', { kind, replace: true })).body.interview;
    const line = await p.line(id);
    open.push(line);
    line.send({ t: 'start', round: plan.rounds[0].round });
    const first = await line.until('asked');
    await line.until('listen');
    if (first.at === 0) {
      const skip = line.got.length;
      line.send({ t: 'type', id: uuid(), text: 'My name is Asha and I am preparing for the DNS course.' });
      await line.until('asked', (m) => m.at === 1, skip);
      await line.until('listen', undefined, skip);
    }
    const from = line.got.length;
    w.speech.heard.push('It floats because it pushes away water', 'and that water weighs as much as the ship.');
    line.utter();
    await line.until('hear', (m) => m.text.includes('water'), from);
    line.utter();
    const answer = await line.until('answer', () => true, from);
    await line.until('asked', (m) => m.at === 2, from);
    await wait(80);
    line.send({ t: 'finish' });
    await line.until('over');
    await w.work();
    return { id, keepSound, answer };
  };

  it('is kept where the institute wants it, for full interviews, and the student can remove it', async () => {
    const p = a.students[0]!.person;
    expect((await talk(p, 'mock')).keepSound).toBe(false);
    expect(await w.db.many(sql`select 1 as ok from answer_sounds`)).toHaveLength(0);
    expect((await a.owner.put('/teach/sound', { on: true })).status).toBe(200);
    expect((await a.owner.get('/teach/overview')).body.institute.keepSound).toBe(true);
    expect((await talk(p, 'drill')).keepSound).toBe(false);
    const { id, keepSound, answer } = await talk(p, 'panel');
    expect(keepSound).toBe(true);
    const report = (await p.get(`/reports/${id}`)).body.report;
    expect(report.answers[0].sounds).toEqual([{ id: answer.id, ms: 400, cut: false }]);
    const heard = await p.get(`/reports/${id}/sound/${answer.id}`);
    expect(heard.status).toBe(200);
    expect(heard.headers['cache-control']).toContain('no-store');
    const stored = (await w.db.one<{ audio: Uint8Array }>(sql`select audio from answer_sounds where turn_id = ${answer.id}`))!.audio;
    expect(splitPackets(stored)).toHaveLength(10);
    // A teacher hears it too, and that is on the record.
    expect((await a.owner.get(`/teach/reports/${id}/sound/${answer.id}`)).status).toBe(200);
    expect((await a.owner.get(`/teach/students/${a.students[0]!.id}`)).body.timeline.some((t: { action: string }) => t.action === 'report.listened')).toBe(true);
    expect((await a.students[1]!.person.get(`/reports/${id}/sound/${answer.id}`)).status).toBe(404);
    expect((await p.get('/me/export')).body.recordings).toHaveLength(1);

    expect((await p.delete(`/reports/${id}/sound`)).body).toEqual({ deleted: 1 });
    expect((await p.get(`/reports/${id}/sound/${answer.id}`)).status).toBe(404);
    expect((await p.get(`/reports/${id}`)).body.report.answers[0]).toMatchObject({ sounds: [], answer: answer.text });

    await talk(p, 'mock');
    await w.db.run(sql`update answer_sounds set created_at = now() - interval '31 days'`);
    await housekeeping(w.db);
    expect(await w.db.many(sql`select 1 as ok from answer_sounds`)).toHaveLength(0);
    await a.owner.put('/teach/sound', { on: false });
  });
});

describe('a second try', () => {
  it('asks the three weakest again, puts both side by side, and counts as no interview', async () => {
    const p = a.students[0]!.person;
    w.model.mark = (id) => ({ 'panel-2': 0, 'panel-4': 1, 'panel-6': 2, 'panel-7': 2 })[id] ?? 4;
    w.model.unsafe = (id) => id === 'panel-6';
    const first = await interview(p, { kind: 'panel', company: 'bsm' });
    const before = (await p.get(`/reports/${first}`)).body.report;
    expect(before.weak).toBe(3);
    const home = (await p.get('/learn')).body;

    w.model.mark = () => 4;
    w.model.unsafe = () => false;
    const made = await p.post('/interviews', { retakeOf: first });
    expect(made.status).toBe(201);
    expect(made.body.interview).toMatchObject({ retakeOf: first, plan: { kind: 'retake', company: 'bsm', rounds: [{ questions: 3 }] } });
    const id = made.body.interview.id as string;
    const line = await p.line(id);
    const { asked } = await line.typeRound('panel', () => 'Now I know: the water it pushes away weighs as much as the ship, so it floats.');
    line.close();
    await w.work();
    expect(asked[0]).toMatch(/^Welcome back\./);
    // The unsafe one first, then the weakest.
    const order = [5, 1, 3].map((n) => before.answers[n].question);
    expect(asked.map((t, i) => t.endsWith(order[i]))).toEqual([true, true, true]);

    const after = (await p.get(`/reports/${id}`)).body.report;
    expect(after).toMatchObject({ kind: 'retake', retakeOf: first, weak: 0, percent: 100, previous: null });
    expect(after.answers.map((x: { mark: number; before: { mark: number } }) => [x.before.mark, x.mark])).toEqual([[2, 4], [0, 4], [1, 4]]);
    expect((await p.get(`/reports/${first}`)).body.report.retakes).toMatchObject([{ id, ready: true }]);

    // Nothing that is counted or averaged has moved, apart from the mistakes that were put right.
    const now = (await p.get('/learn')).body;
    expect(now.allowance).toEqual(home.allowance);
    expect(now.history).toEqual(home.history);
    expect(now.topics.map((t: { attempts: number }) => t.attempts)).toEqual(home.topics.map((t: { attempts: number }) => t.attempts));
    expect(now.mistakes).toBeLessThan(home.mistakes);
    expect((await p.get('/interviews')).body.items.map((x: { id: string }) => x.id)).toEqual([first]);
    expect((await a.owner.get(`/teach/students/${a.students[0]!.id}`)).body).toMatchObject({ stats: { sessions: 1, average: before.percent }, interviews: [{ id: first, company: 'bsm' }] });

    expect((await p.post('/interviews', { retakeOf: id })).status).toBe(409);
    expect((await a.students[1]!.person.post('/interviews', { retakeOf: first })).status).toBe(404);
    await w.db.run(sql`insert into interviews (user_id, kind, plan, status, retake_of, counted_at) select user_id, 'retake', plan, 'complete', retake_of, now() from interviews i, generate_series(1, 2) where i.id = ${id}`);
    const many = await p.post('/interviews', { retakeOf: first });
    expect([many.status, many.body.error.message]).toEqual([429, expect.stringContaining('3 second tries today')]);
  });

  it('is not offered when nothing was weak', async () => {
    const p = a.students[1]!.person;
    w.model.mark = () => 4;
    const id = await interview(p);
    expect((await p.get(`/reports/${id}`)).body.report.weak).toBe(0);
    expect((await p.post('/interviews', { retakeOf: id })).status).toBe(409);
  });
});

describe('what was asked in a real interview', () => {
  const told = { company: 'synergy', heldOn: day(-2), stage: 'interview', outcome: 'waiting', questions: ['Why does a ship float when a nail sinks?', 'Which is the longest river of Bihar?', ' '], notes: 'Two people, twenty minutes.' };

  it('is written down by the student, read by the teacher, and becomes a question with its company and date', async () => {
    const p = a.students[0]!.person;
    for (const wrong of [{ heldOn: day(2) }, { company: 'atlantis' }, { company: 'other' }, { questions: [], notes: '' }]) expect((await p.post('/field-reports', { ...told, ...wrong })).status).toBe(400);
    const { id } = (await p.post('/field-reports', told)).body;
    expect((await p.get('/field-reports')).body.reports).toMatchObject([{ id, companyName: 'Synergy', questions: told.questions.slice(0, 2), read: false }]);
    expect((await a.owner.get('/teach/field-reports')).body.reports).toMatchObject([{ id, student: { name: 'Student 1' } }]);

    const list = await boss.get('/admin/field-reports');
    // The reviewer learns what was asked, not of whom.
    expect(list.text).not.toMatch(/Student 1|twenty minutes/);
    const [report] = list.body.reports;
    expect(report).toMatchObject({ id, institute: 'Rooms Academy', questions: [{ n: 0, state: 'new' }, { n: 1, state: 'new' }] });
    const same = report.questions[0].like[0];
    expect(same.text).toMatch(/float|sink/i);
    expect((await boss.post(`/admin/field-reports/${id}/questions/0`, { action: 'same', questionId: same.id })).status).toBe(200);
    expect((await boss.post(`/admin/field-reports/${id}/questions/0`, { action: 'set_aside' })).status).toBe(409);
    const added = await boss.post(`/admin/field-reports/${id}/questions/1`, { action: 'add', topicId: 'hr.school-marks-and-subjects', text: 'Which river runs through the city you come from?', key: 'Names it and says something true about it.', level: 1 });
    expect(added.status).toBe(201);
    const bank = (await boss.get('/admin/questions')).body.questions as Array<{ id: string; companies: string[]; seenOn: string; status: string; source: string }>;
    expect(bank.find((x) => x.id === added.body.questionId)).toMatchObject({ companies: ['synergy'], seenOn: day(-2), status: 'draft', source: 'reported' });
    expect(bank.find((x) => x.id === same.id)).toMatchObject({ companies: expect.arrayContaining(['synergy']), seenOn: day(-2) });
    expect((await boss.get('/admin/field-reports')).body.reports).toEqual([]);
    expect((await p.get('/field-reports')).body.reports[0].read).toBe(true);

    // The result came later. What a reviewer has gone through stays so; a new question opens it again.
    expect((await p.patch(`/field-reports/${id}`, { ...told, outcome: 'selected' })).status).toBe(200);
    expect((await boss.get('/admin/field-reports')).body.reports).toEqual([]);
    await p.patch(`/field-reports/${id}`, { ...told, questions: [...told.questions, 'How do you spend a free day?'] });
    expect((await boss.get('/admin/field-reports')).body.reports[0].questions.map((x: { state: string }) => x.state)).toEqual(['used', 'used', 'new']);
    expect((await p.get('/me/export')).body.realInterviews).toHaveLength(1);
    expect((await p.delete(`/field-reports/${id}`)).status).toBe(200);
  });
});
