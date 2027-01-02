import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { LONG_ANSWER, day, interview, makeInstitute, makeWorld, uuid, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());
beforeEach(() => {
  w.model.says = '[N] Good.';
  w.model.down = false;
  w.model.mark = () => 3;
  w.model.unsafe = () => false;
});

describe('the plan for today', () => {
  it('begins empty and ticks off what was read, practised, written and filled in', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Today Academy' });
    const p = students[0]!.person;
    const now = async () => (await p.get('/learn')).body;
    const first = await now();
    expect(first.formFilled).toBe(false);
    expect(first.today).toMatchObject({ lesson: { read: false }, practice: { done: 0, of: 3 }, written: { done: 0, of: 10, topic: { id: expect.any(String) } } });

    const lesson = first.today.lesson.id as string;
    await p.get(`/learn/lessons/${encodeURIComponent(lesson)}`);
    await p.post(`/learn/lessons/${encodeURIComponent(lesson)}/read`);
    await p.put('/form', { town: 'Kochi' });
    const { question } = (await p.get('/practice')).body;
    await p.post('/practice', { attemptId: uuid(), questionId: question.id, answer: LONG_ANSWER });
    expect(await now()).toMatchObject({ formFilled: true, today: { lesson: { id: lesson, read: true }, practice: { done: 1 } } });

    // Tomorrow it starts again, with the next lesson.
    await w.db.run(sql`update lesson_reads set read_at = read_at - interval '1 day'`);
    await w.db.run(sql`update answer_marks set created_at = created_at - interval '1 day' where source = 'practice'`);
    const next = (await now()).today;
    expect(next).toMatchObject({ lesson: { read: false }, practice: { done: 0 } });
    expect(next.lesson.id).not.toBe(lesson);
  });
});

describe('an interview', () => {
  it('is planned on the server and never shows the questions or marking points ahead', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Plan Academy' });
    const p = students[0]!.person;
    const r = await p.post('/interviews', { kind: 'mock' });
    expect(r.status).toBe(201);
    const { id, plan } = r.body.interview;
    expect(plan.rounds.map((x: { round: string }) => x.round)).toEqual(['technical', 'core', 'hr']);
    expect(r.text + (await p.get(`/interviews/${id}`)).text).not.toMatch(/"key"|marking|slots|"question"/i);
    // A second start offers the one in progress instead of making another.
    expect((await p.post('/interviews', { kind: 'drill' })).body).toMatchObject({ created: false, interview: { id } });
    // Two tabs pressing Start together make one.
    await p.post(`/interviews/${id}/finish`);
    const both = await Promise.all([p.post('/interviews', { kind: 'drill' }), p.post('/interviews', { kind: 'drill' })]);
    expect(both.map((x) => x.body.interview.id)[0]).toBe(both.map((x) => x.body.interview.id)[1]);
  });

  it('asks the approved questions word for word, marks the answers, and reports', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Report Academy' });
    const p = students[0]!.person;
    w.model.mark = (id) => (id.endsWith('-1') ? 1 : 3);
    const id = await interview(p);
    const view = (await p.get(`/reports/${id}`)).body;
    expect(view.status).toBe('ready');
    expect(view.report.answers).toHaveLength(5);
    expect(view.report.percent).toBe(65); // (1 + 3 * 4) of 20
    expect(view.report.answers[0].answer).toBe(LONG_ANSWER);
    const turns = (await p.get(`/interviews/${id}`)).body.turns as Array<{ role: string; text: string }>;
    const hasIntro = turns[0]!.text.includes('Before we get into the questions');
    expect(turns.map((t) => t.role).join()).toBe(Array(hasIntro ? 6 : 5).fill('interviewer,candidate').join());
    expect(turns[0]!.text).toMatch(hasIntro ? /^Hello, good to meet you\. I'm \w+\. Before we get into the questions/ : /^Hello, good to meet you\. I'm \w+\./);
    expect(turns[2]!.text).toMatch(/^Good\. \S/);
    for (const a of view.report.answers) expect(turns.some((t) => t.text.endsWith(a.question))).toBe(true);

    const list = (await p.get('/interviews')).body.items;
    expect(list[0]).toMatchObject({ id, percent: 65, report: 'ready', answered: 5 });
    const home = (await p.get('/learn')).body;
    expect(home.history).toHaveLength(1);
    expect(home.streak).toBe(1);
    expect(home.allowance).toMatchObject({ today: 1, perDay: 5, total: 1 });

    // The teacher sees it, corrects it, and can put it back.
    const seen = (await owner.get(`/teach/reports/${id}`)).body;
    expect(seen.transcript).toHaveLength(turns.length);
    const first = seen.report.answers[0];
    expect((await owner.patch(`/teach/marks/${first.id}`, { mark: 9, reason: 'Too high.' })).status).toBe(400);
    expect((await owner.patch(`/teach/marks/${first.id}`, { mark: 4, reason: '' })).status).toBe(400);
    expect((await owner.patch(`/teach/marks/${first.id}`, { mark: 4, reason: 'You gave the full reason.' })).status).toBe(200);
    const after = (await p.get(`/reports/${id}`)).body.report;
    expect(after.percent).toBe(80);
    expect(after.answers[0]).toMatchObject({ mark: 4, corrected: true, reason: 'You gave the full reason.' });
    expect((await owner.get('/teach/students')).body.students[0].average).toBe(80);
    await owner.patch(`/teach/marks/${first.id}`, { restore: true });
    expect((await p.get(`/reports/${id}`)).body.report).toMatchObject({ percent: 65 });

    await owner.post(`/teach/reports/${id}/comments`, { body: 'Well done, Asha.\nWork on speed.' });
    expect((await p.get('/learn')).body.comments).toHaveLength(1);
    expect((await p.get(`/reports/${id}`)).body.report.comments[0].body).toContain('Work on speed.');
    expect((await p.get('/learn')).body.comments).toHaveLength(0);
  });

  it('does not come back with a question just heard, whether or not that interview was finished or marked', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Fresh Academy' });
    const p = students[0]!.person;
    for (const whole of [true, false, true, false, true]) {
      const { id, plan } = (await p.post('/interviews', { kind: 'drill', replace: true })).body.interview;
      const line = await p.line(id);
      if (whole) await line.typeRound(plan.rounds[0].round);
      else {
        line.send({ t: 'start', round: plan.rounds[0].round, typed: true });
        const first = await line.until('asked');
        if (first.at === 0) {
          const from = line.got.length;
          line.send({ t: 'type', id: uuid(), text: 'I am Asha, applying for the deck cadet course.' });
          await line.until('asked', (m) => m.at === 1, from);
        }
      }
      line.close();
      await line.gone();
    }
    const heard = await w.db.many<{ q: string }>(sql`
      select i.plan->'rounds'->t.round->'slots'->t.slot->>'questionId' as q from interviews i join interview_turns t on t.interview_id = i.id
       where i.user_id = (select user_id from members where id = ${students[0]!.id}) and t.role = 'interviewer' and t.kind = 'main'`);
    expect(heard).toHaveLength(17);
    expect(new Set(heard.map((x) => x.q)).size).toBe(17);
  });

  it('gives no score to one left after a good answer or two, and leaves it out of every comparison', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'Short Academy' });
    const { person: p, id: member } = students[0]!;
    await owner.post('/teach/assignments', { type: 'interview', kind: 'drill', dueOn: day(2), batchId });
    const partly = async (answers: number) => {
      const { id, plan } = (await p.post('/interviews', { kind: 'drill' })).body.interview;
      const line = await p.line(id);
      line.send({ t: 'start', round: plan.rounds[0].round, typed: true });
      let from = 0;
      const first = await line.next(['asked'], from);
      from = first.at;
      if (first.m.t === 'asked' && first.m.at === 0) {
        line.send({ t: 'type', id: uuid(), text: 'I am Asha, applying for the deck cadet course.' });
        from = (await line.next(['asked'], from)).at;
      }
      for (let i = 0; i < answers; i++) {
        line.send({ t: 'type', id: uuid(), text: LONG_ANSWER });
        from = (await line.next(['asked'], from)).at;
      }
      line.close();
      await line.gone();
      await p.post(`/interviews/${id}/finish`);
      await w.work();
      return id;
    };
    w.model.mark = () => 4;
    const short = await partly(1);
    const { status, report } = (await p.get(`/reports/${short}`)).body;
    expect([status, report.percent, report.band, report.answers.length]).toEqual(['ready', null, null, 1]);
    expect((await p.get('/interviews')).body.items[0]).toMatchObject({ id: short, percent: null, answered: 1, report: 'ready' });
    let home = (await p.get('/learn')).body;
    expect([home.history[0].percent, home.week.done, home.assignments[0].doneAt]).toEqual([null, [], null]);
    // It is on record all the same, and what was answered counts for the topic.
    expect(home.topics.filter((t: { attempts: number }) => t.attempts > 0)).toHaveLength(1);
    let seen = (await owner.get(`/teach/students/${member}`)).body;
    expect(seen.stats).toMatchObject({ sessions: 1, average: null, last: null });
    expect(seen.interviews[0]).toMatchObject({ percent: null, report: 'ready' });
    await owner.patch(`/teach/marks/${report.answers[0].id}`, { mark: 3, reason: 'The reason was missing.' });
    expect((await p.get(`/reports/${short}`)).body.report.percent).toBeNull();

    w.model.mark = () => 2;
    const whole = await interview(p);
    expect((await p.get(`/reports/${whole}`)).body.report).toMatchObject({ percent: 50, previous: null });
    home = (await p.get('/learn')).body;
    expect([home.week.done, Boolean(home.assignments[0].doneAt)]).toEqual([['drill'], true]);
    expect((await p.get('/learn/progress')).body).toMatchObject({ average: 50, interviews: [{ percent: null }, { percent: 50 }] });
    seen = (await owner.get(`/teach/students/${member}`)).body;
    expect(seen.stats).toMatchObject({ sessions: 2, average: 50, last: 50 });

    // Three of five is enough, and is compared with the last one that had a score.
    w.model.mark = () => 3;
    expect((await p.get(`/reports/${await partly(3)}`)).body.report).toMatchObject({ percent: 75, previous: { percent: 50 } });
  });

  it('keeps going when the model is down, and writes the report later', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Outage Academy' });
    const p = students[0]!.person;
    w.model.down = true;
    const id = await interview(p, {}, () => 'no idea');
    expect((await p.get(`/reports/${id}`)).body.status).toBe('pending');
    w.model.down = false;
    // Waiting out the back-off is the queue's business; here it is made due.
    await w.db.run(sql`update jobs set available_at = now() where key = ${id}`);
    await w.work();
    const r = (await p.get(`/reports/${id}`)).body;
    expect(r.status).toBe('ready');
    // The pretend model gave 3s, but "no idea" is worth nothing.
    expect(r.report.percent).toBe(0);
  });

  it('gives up on a report after several failures, says so, and lets it be tried again', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Retry Academy' });
    const p = students[0]!.person;
    w.model.down = true;
    const id = await interview(p);
    for (let i = 0; i < 12; i++) {
      await w.db.run(sql`update jobs set available_at = now() where key = ${id} and status = 'queued'`);
      await w.work();
    }
    expect((await p.get(`/reports/${id}`)).body.status).toBe('failed');
    expect((await boss.get('/admin/health')).text).toContain('job report');
    w.model.down = false;
    expect((await owner.post(`/teach/reports/${id}/retry`)).body).toEqual({ queued: true });
    await w.work();
    expect((await p.get(`/reports/${id}`)).body.status).toBe('ready');
  });

  it('counts an interview only once something was answered, and stops at the daily limit', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Limit Academy', daily: 1 });
    const p = students[0]!.person;
    const empty = (await p.post('/interviews', { kind: 'drill' })).body.interview.id;
    expect((await p.post(`/interviews/${empty}/finish`)).body).toEqual({ outcome: 'empty' });
    await interview(p);
    const stop = await p.post('/interviews', { kind: 'drill' });
    expect(stop.status).toBe(429);
    expect(stop.body.error.message).toContain('come back tomorrow');
    expect((await p.get('/practice')).status).toBe(200);
  });

  it('keeps one student away from another’s interviews and reports', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Private Academy', students: 2 });
    const [a, b] = students.map((x) => x.person) as [Person, Person];
    const id = await interview(a);
    for (const [m, path] of [['GET', `/interviews/${id}`], ['POST', `/interviews/${id}/finish`], ['GET', `/reports/${id}`], ['POST', `/reports/${id}/retry`]]) {
      expect((await b.call(m!, path!, m === 'POST' ? {} : undefined)).status).toBe(404);
    }
    const line = await b.line(id);
    expect((await line.gone()).code).toBe(4400);
  });
});

describe('practice', () => {
  it('marks at once, is safe to resend, and does not count a retry after seeing the answer', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Practice Academy' });
    const p = students[0]!.person;
    const q = (await p.get('/practice')).body.question;
    expect(q.key).toBeUndefined();
    const body = { attemptId: uuid(), questionId: q.id, answer: 'It is because of the density of the water around it.' };
    const first = await p.post('/practice', body);
    expect(first.body).toMatchObject({ mark: 3, counted: true, label: 'Good' });
    expect(first.body.points).toBeTruthy();
    expect((await p.post('/practice', body)).body.id).toBe(body.attemptId);
    expect((await p.post('/practice', { ...body, attemptId: uuid() })).body.counted).toBe(false);
    expect((await p.get('/learn')).body.practiceDone).toBe(2);
    const audio = await p.get(`/practice/questions/${q.id}/audio`);
    expect(audio.status).toBe(200);
    expect(audio.headers['content-type']).toBe('application/octet-stream');
    expect((await p.get('/practice/questions/not-a-question/audio')).status).toBe(404);
  });

  it('brings back what was wrong', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Mistake Academy' });
    const p = students[0]!.person;
    expect((await p.get('/practice?mode=mistakes')).body.question).toBeNull();
    w.model.mark = () => 1;
    const q = (await p.get('/practice')).body.question;
    await p.post('/practice', { attemptId: uuid(), questionId: q.id, answer: 'It floats because it is made of light steel.' });
    expect((await p.get('/practice?mode=mistakes')).body).toMatchObject({ question: { id: q.id, lastMark: 1 }, left: 1 });
    expect((await p.get('/learn')).body.mistakes).toBe(1);
    // The home page never promises more than practice has: not after a question is withdrawn, nor once it is put right.
    const open = async () => [(await p.get('/learn')).body.mistakes, (await p.get('/practice?mode=mistakes')).body.left];
    const decide = (status: string) => boss.post('/admin/questions/decide', { items: [{ id: q.id, version: 1 }], status });
    expect((await decide('rejected')).status).toBe(200);
    expect(await open()).toEqual([0, 0]);
    await decide('draft');
    expect(await open()).toEqual([1, 1]);
    w.model.mark = () => 3;
    await p.post('/practice', { attemptId: uuid(), questionId: q.id, answer: 'It pushes aside water that weighs as much as the ship.' });
    expect(await open()).toEqual([0, 0]);
  });
});

describe('the course', () => {
  it('shows thirteen weeks, writes a lesson once, and marks it read', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Course Academy' });
    const p = students[0]!.person;
    const course = (await p.get('/learn/course')).body;
    expect(course.weeks).toHaveLength(13);
    expect(course.week).toBe(2);
    // A deck cadet is not sent the engineers' topics.
    const topics = course.weeks.flatMap((x: { topics: Array<{ id: string }> }) => x.topics.map((t) => t.id));
    expect(topics).not.toContain('core.the-engine-room');
    const before = w.model.prompts.length;
    const all = await Promise.all([1, 2, 3].map(() => p.get('/learn/lessons/core.fire-on-board')));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(w.model.prompts.length - before).toBe(1);
    expect(all[0]!.body).toMatchObject({ topic: 'fire on board', safety: true, checked: false, read: false });
    await p.post('/learn/lessons/core.fire-on-board/read');
    expect((await p.get('/learn/lessons/core.fire-on-board')).body.read).toBe(true);
    expect((await p.get('/learn/lessons/core.the-engine-room')).status).toBe(404);
  });

  it('sets work for a batch or for one student, and marks it done as it is done', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'Work Academy', students: 2 });
    const [a, b] = students as [typeof students[0], typeof students[0]];
    const drill = (await owner.post('/teach/assignments', { type: 'interview', kind: 'drill', dueOn: day(2), batchId })).body.assignment;
    const own = (await owner.post('/teach/assignments', { type: 'practice', amount: 2, dueOn: day(1), memberIds: [a!.id] })).body.assignment;
    const read = (await owner.post('/teach/assignments', { type: 'lesson', topicId: 'core.fire-on-board', dueOn: day(1), batchId })).body.assignment;
    expect((await owner.post('/teach/assignments', { type: 'lesson', dueOn: day(1), batchId })).status).toBe(400);
    expect((await owner.post('/teach/assignments', { type: 'practice', dueOn: day(-1), batchId })).status).toBe(400);
    const mine = (await a!.person.get('/learn')).body.assignments as Array<{ id: string }>;
    expect(mine.map((x) => x.id).sort()).toEqual([drill.id, own.id, read.id].sort());
    expect((await b!.person.get('/learn')).body.assignments).toHaveLength(2);

    await interview(a!.person, { assignmentId: drill.id });
    for (let i = 0; i < 2; i++) {
      const q = (await a!.person.get('/practice')).body.question;
      await a!.person.post('/practice', { attemptId: uuid(), questionId: q.id, answer: LONG_ANSWER });
    }
    await a!.person.get('/learn/lessons/core.fire-on-board');
    await a!.person.post('/learn/lessons/core.fire-on-board/read');
    expect((await a!.person.get('/learn')).body.assignments.every((x: { doneAt: string | null }) => x.doneAt)).toBe(true);
    const list = (await owner.get('/teach/assignments')).body.assignments as Array<{ id: string; people: number; done: number }>;
    expect(list.find((x) => x.id === drill.id)).toMatchObject({ people: 2, done: 1 });
    expect((await owner.get(`/teach/assignments/${drill.id}`)).body.people.map((x: { doneAt: string | null }) => Boolean(x.doneAt)).sort()).toEqual([false, true]);
    // Someone else's assignment cannot be used to start an interview.
    expect((await b!.person.post('/interviews', { assignmentId: own.id })).status).toBe(404);
  });

  it('shows announcements to the right batch until they are read', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'News Academy' });
    const other = (await owner.post('/teach/batches', { name: 'Other', course: null, startsOn: day(0) })).body.batch.id;
    const a = (await owner.post('/teach/announcements', { title: 'Uniform on Friday', body: 'Come at nine.', batchId })).body.id;
    await owner.post('/teach/announcements', { title: 'Not for you', body: '', batchId: other });
    const news = (await students[0]!.person.get('/learn')).body.announcements;
    expect(news.map((n: { title: string }) => n.title)).toEqual(['Uniform on Friday']);
    await students[0]!.person.post(`/announcements/${a}/read`);
    expect((await students[0]!.person.get('/learn')).body.announcements[0].read).toBe(true);
    expect((await owner.get('/teach/announcements')).body.announcements.find((x: { id: string }) => x.id === a).reads).toBe(1);
  });

  it('answers the progress page, also after the course has ended', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'Progress Academy' });
    const p = students[0]!.person;
    await interview(p, { kind: 'mock' });
    await owner.patch(`/teach/batches/${batchId}`, { endsOn: day(-1) });
    const r = (await p.get('/learn/progress')).body;
    expect(r).toMatchObject({ average: 75, band: 'Good', answered: 13, streak: 1 });
    expect(r.rounds.map((x: { marked: number }) => x.marked)).toEqual([5, 4, 4]);
    const heat = (await owner.get(`/teach/batches/${batchId}`)).body;
    expect(Object.keys(heat.students[0].marks).length).toBeGreaterThan(5);
    const over = (await owner.get('/teach/overview')).body;
    expect(over.totals).toMatchObject({ students: 1, interviews: 1, average: 75 });
    expect(over.activity.at(-1)).toMatchObject({ interviews: 1, students: 1 });
  });
});

describe('content', () => {
  it('lets a reviewer approve and edit questions, but nothing else', async () => {
    const made = (await boss.post('/admin/people', { name: 'Captain Rao', email: 'captain@nerv.test', platformRole: 'reviewer' })).body;
    const r = w.person();
    expect((await r.post('/auth/reset', { token: made.resetToken, password: 'northern star 55 watch' })).body.next).toBe('home');
    expect((await r.get('/admin/overview')).status).toBe(404);
    expect((await r.get('/admin/people')).status).toBe(404);
    expect((await r.get('/teach/overview')).status).toBe(404);
    const { questions } = (await r.get('/admin/questions')).body as { questions: Array<{ id: string; version: number; text: string }> };
    const q = questions[0]!;
    const edit = await r.patch(`/admin/questions/${encodeURIComponent(q.id)}`, { version: q.version, text: `${q.text} Explain.`, status: 'approved' });
    expect(edit.body).toEqual({ version: q.version + 1, status: 'approved' });
    expect((await r.patch(`/admin/questions/${encodeURIComponent(q.id)}`, { version: q.version, status: 'rejected' })).status).toBe(409);
    expect((await r.post('/admin/questions/decide', { status: 'rejected', items: [{ id: q.id, version: q.version }] })).body).toEqual({ saved: 0, skipped: 1 });
    expect((await r.patch(`/admin/questions/${encodeURIComponent(q.id)}`, { version: q.version + 1, key: '', status: 'approved' })).body.error.field).toBe('key');
    // Editing without deciding takes approval away.
    expect((await r.patch(`/admin/questions/${encodeURIComponent(q.id)}`, { version: q.version + 1, key: 'New points here.' })).body.status).toBe('draft');
    expect((await r.get(`/admin/questions/${encodeURIComponent(q.id)}/history`)).body.versions).toHaveLength(2);
    const topicId = 'core.man-overboard';
    expect((await r.post('/admin/questions/draft', { topicId })).body.added).toBe(1);

    const lesson = { idea: 'Shout, throw a lifebuoy, never lose sight.', points: ['Shout "man overboard".', 'Throw a lifebuoy.'], example: '', trap: '', body: '', links: [{ label: 'Bad', url: 'javascript:alert(1)' }] };
    expect((await r.put(`/admin/lessons/${topicId}`, { version: 0, approve: true, content: lesson })).body.error.field).toBe('links');
    lesson.links = [{ label: 'Video', url: 'https://example.org/mob' }];
    expect((await r.put(`/admin/lessons/${topicId}`, { version: 0, approve: true, content: lesson })).body).toEqual({ version: 1, status: 'approved' });
    expect((await r.put(`/admin/lessons/${topicId}`, { version: 0, approve: true, content: lesson })).status).toBe(409);
    const { students } = await makeInstitute(w, boss, { name: 'Lesson Academy' });
    expect((await students[0]!.person.get(`/learn/lessons/${topicId}`)).body).toMatchObject({ checked: true, links: lesson.links });
  });

  it('asks only approved questions in production', async () => {
    const { Content } = await import('../learning/content.js');
    const strict = new Content(w.db, { askDrafts: false }, w.model);
    const approved = await w.db.one<{ n: number }>(sql`select count(*)::int as n from questions where status = 'approved'`);
    expect(await strict.bank()).toHaveLength(approved!.n);
    expect((await new Content(w.db, { askDrafts: true }, w.model).bank()).length).toBeGreaterThan(approved!.n);
  });
});
