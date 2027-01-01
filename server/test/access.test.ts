/**
 * Who may do what, checked against every route there is. A new route without an
 * entry here fails the test, so nobody has to remember to ask the question.
 */

import { Agent, request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { codeAt, currentStep } from '../auth/totp.js';
import { hashPassword } from '../auth/passwords.js';
import { sql } from '../db/index.js';
import { housekeeping } from '../jobs/index.js';
import { saveSound } from '../learning/sound.js';
import { AdpcmEncoder } from '../../shared/adpcm.js';
import { LIMITS } from '../lib/limits.js';
import { PASSWORD, day, interview, makeInstitute, makeWorld, uuid, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());

/** An account that belongs to no institute. */
async function loner(name: string, role: 'reviewer' | null = null): Promise<{ person: Person; email: string; id: string }> {
  const email = `${name.toLowerCase().replace(/\W/g, '')}-${uuid().slice(0, 6)}@nerv.test`;
  const { id } = (await w.db.one<{ id: string }>(sql`insert into users (name, email, password_hash, platform_role) values (${name}, ${email}, ${await hashPassword(PASSWORD)}, ${role}) returning id`))!;
  const person = w.person();
  await person.signIn(email);
  return { person, email, id };
}

async function teacherOf(owner: Person, email: string, batchIds: string[] | null): Promise<{ person: Person; id: string }> {
  const made = await owner.post('/teach/staff', { name: 'Teacher T', email, role: 'teacher', batchIds });
  const person = w.person();
  await person.post('/join', { code: made.body.joinCode, password: PASSWORD });
  return { person, id: made.body.id };
}

const filled = (path: string) =>
  path.replace(':action', 'pause').replace(':topicId', 'maritime.moments').replace(':questionId', 'some.question.id').replace(':fingerprint', 'a'.repeat(24)).replace(':week', '1').replace(/:\w+/g, () => uuid());

describe('every route', () => {
  it('lets in exactly who its rule names', async () => {
    const a = await makeInstitute(w, boss, { name: 'Rules Academy' });
    const teacher = (await teacherOf(a.owner, 'teacher@rules.test', null)).person;
    const reviewer = (await loner('Reviewer', 'reviewer')).person;
    const nobody = (await loner('Nobody')).person;
    const people = { stranger: w.person(), nobody, student: a.students[0]!.person, teacher, owner: a.owner, reviewer };
    // What someone who may not come in is told. Where nothing is listed, they are let through the gate.
    const refused: Record<string, Partial<Record<keyof typeof people, number>>> = {
      public: {},
      account: { stranger: 401 },
      learner: { stranger: 401, nobody: 403 },
      staff: { stranger: 401, nobody: 404, student: 404, reviewer: 404 },
      owner: { stranger: 401, nobody: 404, student: 404, reviewer: 404, teacher: 403 },
      reviewer: { stranger: 401, nobody: 404, student: 404, teacher: 404, owner: 404 },
      admin: { stranger: 401, nobody: 404, student: 404, teacher: 404, owner: 404, reviewer: 404 },
    };
    const rules = w.app.rules.filter((r) => !r.socket);
    expect(rules.length).toBeGreaterThan(80);
    for (const r of rules) {
      for (const [name, status] of Object.entries(refused[r.gate]!)) {
        const got = await people[name as keyof typeof people].call(r.method, filled(r.path), r.method === 'GET' || r.method === 'DELETE' ? undefined : {});
        expect([name, r.method, r.path, got.status]).toEqual([name, r.method, r.path, status]);
      }
      w.s.limiter.clear();
    }
  }, 60_000);

  it('is checked however its address is written', async () => {
    const [host, port] = (await w.address()).split(':') as [string, string];
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    /** Sends the address exactly as it is, which neither a browser nor `inject` would do. */
    const ask = (method: string, path: string, headers: Record<string, string> = { origin: 'http://localhost:5173' }) =>
      new Promise<{ status: number; text: string }>((resolve, reject) => {
        const q = request({ host, port, method, path, agent, headers: { 'content-type': 'application/json', ...headers } }, (r) => {
          let text = '';
          r.on('data', (d: Buffer) => (text += d.toString()));
          r.on('end', () => resolve({ status: r.statusCode!, text }));
        });
        q.on('error', reject);
        q.end(method === 'GET' || method === 'DELETE' ? undefined : '{}');
      });
    const written = ['/%61pi/v1', '/api/%761', '/%61%70%69/%76%31', 'http://any.host/api/v1'];
    for (const r of w.app.rules.filter((x) => !x.socket && x.gate !== 'public')) {
      for (const start of written) {
        const got = await ask(r.method, start + filled(r.path));
        expect([start, r.method, r.path, got.status]).toEqual([start, r.method, r.path, 401]);
      }
      w.s.limiter.clear();
    }
    for (const start of written) {
      const got = await ask('POST', `${start}/auth/logout`, { origin: 'https://elsewhere.example' });
      expect([start, got.status, got.text.includes('another site')]).toEqual([start, 403, true]);
    }
    expect(JSON.parse((await ask('GET', '/api/v1/%zz')).text)).toMatchObject({ error: { code: 'validation' } });
    agent.destroy();
  }, 60_000);

  it('never lets an id from elsewhere through, whoever sends it', async () => {
    const a = await makeInstitute(w, boss, { name: 'Harbour Academy', students: 2 });
    const b = await makeInstitute(w, boss, { name: 'Outside Academy' });
    const [one, two] = a.students as [(typeof a.students)[0], (typeof a.students)[0]];
    const spare = (await a.owner.post('/teach/batches', { name: 'Spare', course: 'gme', startsOn: day(5) })).body.batch.id as string;
    const limited = await teacherOf(a.owner, 'limited@harbour.test', [spare]);
    const outside = await teacherOf(b.owner, 'teacher@outside.test', null);
    const other = await teacherOf(a.owner, 'second@harbour.test', null);
    const interviewId = await interview(one.person);
    const report = (await one.person.get(`/reports/${interviewId}`)).body.report;
    const mark = report.answers[0].id as string;
    const comment = (await a.owner.post(`/teach/reports/${interviewId}/comments`, { body: 'Well done.' })).body.id as string;
    const work = (await a.owner.post('/teach/assignments', { type: 'interview', kind: 'drill', dueOn: day(3), batchId: a.batchId })).body.assignment.id as string;
    const both = (await a.owner.post('/teach/assignments', { type: 'practice', dueOn: day(3), memberIds: [one.id, two.id] })).body.assignment.id as string;
    const news = (await a.owner.post('/teach/announcements', { title: 'Hello', body: '', batchId: a.batchId })).body.id as string;
    const session = (await one.person.get('/auth/sessions')).body.sessions[0].id as string;
    // Something was said aloud, and what a real interview was like.
    const turn = (await w.db.one<{ id: string }>(sql`select id from interview_turns where interview_id = ${interviewId} and role = 'candidate' limit 1`))!.id;
    const sound = () => saveSound(w.db, interviewId, turn, [new AdpcmEncoder().encode(new Int16Array(640))], false);
    await sound();
    const told = { company: 'msc', heldOn: day(-1), stage: 'interview', outcome: 'waiting', questions: ['Why does a ship float?'], notes: 'Student 1 was asked this.' };
    const field = (await one.person.post('/field-reports', told)).body.id as string;
    const live = (await two.person.post('/interviews', { kind: 'drill' })).body.interview.id as string;

    const idea = (await w.db.one<{ id: string }>(sql`insert into learner_ideas (user_id, topic_id, name, strength, first) select user_id, 'technical.electricity', 'series and parallel', 0.1, 0.1 from members where id = ${one.id} returning id`))!.id;
    const talk = (await one.person.post('/learn/coach', { topicId: 'technical.electricity', mode: 'teach' })).body.id as string;

    // A finished written test, and one that is still open.
    const test = (await one.person.post('/cet/attempts', { what: 'subject:maths' })).body.id as string;
    await one.person.put(`/cet/attempts/${test}/answers`, { rev: 1, answers: '0'.repeat(25) });
    await one.person.post(`/cet/attempts/${test}/finish`);
    const drill = (await one.person.post('/cet/attempts', { what: 'topic:physics.motion' })).body.id as string;
    const paper = (await one.person.post('/cet/attempts', { what: 'subject:physics' })).body.id as string;

    // Teacher curriculum, resource PDF, custom question bank item, and a live custom test.
    await a.owner.put('/teach/curriculum/2', { title: 'Custom Week 2', summary: 'Focus on safety.', benchmark: false, topics: [] });
    const pdfData = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF').toString('base64');
    const resourceId = (await a.owner.post('/teach/resources', {
      kind: 'pdf', title: 'Bridge Watch Guide', batchId: a.batchId,
      file: { name: 'bridge.pdf', mimeType: 'application/pdf', dataBase64: pdfData },
    })).body.resource.id as string;
    const bankQId = (await a.owner.post('/teach/question-bank', {
      questions: [{ subject: 'maritime', topic: 'COLREGs', level: 2, text: 'Which side is port?', options: ['Left', 'Right', 'Bow', 'Stern'], answer: 0, solution: 'Port is left.' }],
    })).body.questions[0].id as string;
    const customTestId = (await a.owner.post('/teach/custom-tests', {
      title: 'Batch Quiz 1', batchId: a.batchId, minutes: 20, wrong: 0.25, status: 'live',
      questions: [{ text: 'What is the SI unit of force?', options: ['Newton', 'Pascal', 'Joule', 'Watt'], answer: 0, solution: 'Force is measured in Newtons.' }],
    })).body.test.id as string;
    await one.person.post(`/custom-tests/${customTestId}/start`, {});

    // Psychometric attempt, 300-word essay attempt, and a custom sponsorship drive notice.
    const pfId = (await one.person.post('/prep/psychometric', {
      kind: 'sjt',
      answers: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`sjt${String(i + 1).padStart(2, '0')}`, 'a'])),
    })).body.attempt.id as string;
    const essayId = (await one.person.post('/prep/essays', {
      promptId: 'ae-why-sea',
      body: 'I want to join the Merchant Navy because I value disciplined teamwork, structured watchkeeping, and global trade logistics. Growing up near a coastal port taught me to respect the sea, follow safety procedures calmly under pressure, and keep learning every day. At sea, every officer relies on checklists, clear bridge communication, and mutual trust so the crew and vessel stay safe across long voyages. I am prepared for time away from home, physical routine, and continuous technical growth as a deck cadet.',
      durationSec: 240,
      pasted: false,
    })).body.attempt.id as string;
    const driveId = (await a.owner.post('/teach/drives', {
      companyId: 'anglo-eastern',
      title: 'Anglo-Eastern DNS Aug Batch',
      intake: 'Aug 2027',
      programme: 'DNS',
      status: 'open',
      eligibility: '60% PCM, IMU-CET mandatory',
    })).body.id as string;

    type Try = [method: string, path: string, body?: unknown];
    /** Every staff and owner route that carries an id, with a request its own institute could really make. */
    const staff: Record<string, Try[]> = {
      'GET /teach/students/:id': [['GET', `/teach/students/${one.id}`]],
      'PATCH /teach/students/:id': [['PATCH', `/teach/students/${one.id}`, { name: 'Changed Name' }]],
      'DELETE /teach/students/:id': [['DELETE', `/teach/students/${two.id}`]],
      'POST /teach/students/:id/:action': (['pause', 'resume', 'sign-out', 'reset-password', 'leave', 'restore', 'reset-consent'] as const).map((x) => ['POST', `/teach/students/${two.id}/${x}`, {}]),
      'POST /teach/students': [['POST', '/teach/students', { batchId: a.batchId, people: [{ name: 'Mole' }] }]],
      'POST /teach/students/bulk': [['POST', '/teach/students/bulk', { ids: [one.id, two.id], action: 'set-batch', batchId: a.batchId }]],
      'GET /teach/batches/:id': [['GET', `/teach/batches/${a.batchId}`]],
      'PATCH /teach/batches/:id': [['PATCH', `/teach/batches/${a.batchId}`, { name: 'Changed' }]],
      'POST /teach/batches/:id/link': [['POST', `/teach/batches/${a.batchId}/link`, { action: 'open' }]],
      'GET /teach/reports/:id': [['GET', `/teach/reports/${interviewId}`]],
      'GET /teach/reports/:id/sound/:answer': [['GET', `/teach/reports/${interviewId}/sound/${turn}`]],
      'POST /teach/reports/:id/retry': [['POST', `/teach/reports/${interviewId}/retry`, {}]],
      'POST /teach/reports/:id/comments': [['POST', `/teach/reports/${interviewId}/comments`, { body: 'Hello there.' }]],
      'POST /teach/reports/:id/fair-play': [['POST', `/teach/reports/${interviewId}/fair-play`, {}]],
      'PATCH /teach/marks/:id': [['PATCH', `/teach/marks/${mark}`, { mark: 0, reason: 'Changed by someone.' }]],
      'DELETE /teach/comments/:id': [['DELETE', `/teach/comments/${comment}`]],
      'GET /teach/cet/attempts/:id': [['GET', `/teach/cet/attempts/${test}`]],
      'GET /teach/assignments/:id': [['GET', `/teach/assignments/${work}`], ['GET', `/teach/assignments/${both}`]],
      'PATCH /teach/assignments/:id': [['PATCH', `/teach/assignments/${work}`, { title: 'Changed' }], ['PATCH', `/teach/assignments/${both}`, { closed: true }]],
      'POST /teach/assignments': [['POST', '/teach/assignments', { type: 'practice', dueOn: day(3), batchId: a.batchId }], ['POST', '/teach/assignments', { type: 'practice', dueOn: day(3), memberIds: [one.id] }]],
      'POST /teach/announcements': [['POST', '/teach/announcements', { title: 'Mole', body: '', batchId: a.batchId }]],
      'DELETE /teach/assignments/:id': [['DELETE', `/teach/assignments/${both}`]],
      'DELETE /teach/announcements/:id': [['DELETE', `/teach/announcements/${news}`]],
      'DELETE /teach/batches/:id': [['DELETE', `/teach/batches/${a.batchId}`]],
      'PATCH /teach/staff/:id': [['PATCH', `/teach/staff/${other.id}`, { name: 'Changed', batchIds: null }]],
      'POST /teach/staff/:id/:action': (['pause', 'resume', 'sign-out', 'reset-password', 'leave', 'restore'] as const).map((x) => ['POST', `/teach/staff/${other.id}/${x}`, {}]),
      'GET /teach/resources/:id/file': [['GET', `/teach/resources/${resourceId}/file`]],
      'PATCH /teach/resources/:id': [['PATCH', `/teach/resources/${resourceId}`, { downloadLocked: true }]],
      'DELETE /teach/resources/:id': [['DELETE', `/teach/resources/${resourceId}`]],
      'DELETE /teach/question-bank/:id': [['DELETE', `/teach/question-bank/${bankQId}`]],
      'GET /teach/custom-tests/:id': [['GET', `/teach/custom-tests/${customTestId}`]],
      'PATCH /teach/custom-tests/:id': [['PATCH', `/teach/custom-tests/${customTestId}`, { title: 'Batch Quiz Updated' }]],
      'DELETE /teach/custom-tests/:id': [['DELETE', `/teach/custom-tests/${customTestId}`]],
      'PATCH /teach/drives/:id': [['PATCH', `/teach/drives/${driveId}`, { status: 'closing_soon' }]],
      'DELETE /teach/drives/:id': [['DELETE', `/teach/drives/${driveId}`]],
    };
    /** The same for what belongs to one student. */
    const own: Record<string, Try[]> = {
      'GET /interviews/:id': [['GET', `/interviews/${interviewId}`]],
      'GET /learn/coach/:id': [['GET', `/learn/coach/${talk}`]],
      'POST /learn/coach/:id': [['POST', `/learn/coach/${talk}`, { at: 1, said: 'Current flows.' }]],
      'GET /reports/:id': [['GET', `/reports/${interviewId}`]],
      'GET /reports/:id/sound/:answer': [['GET', `/reports/${interviewId}/sound/${turn}`]],
      'DELETE /reports/:id/sound': [['DELETE', `/reports/${interviewId}/sound`]],
      'PATCH /field-reports/:id': [['PATCH', `/field-reports/${field}`, { ...told, outcome: 'next' }]],
      'DELETE /field-reports/:id': [['DELETE', `/field-reports/${field}`]],
      'DELETE /learn/ideas/:id': [['DELETE', `/learn/ideas/${idea}`]],
      'GET /cet/attempts/:id': [['GET', `/cet/attempts/${test}`], ['GET', `/cet/attempts/${paper}`]],
      'PUT /cet/attempts/:id/answers': [['PUT', `/cet/attempts/${paper}/answers`, { rev: 1, answers: '1'.repeat(25) }]],
      'POST /cet/attempts/:id/check': [['POST', `/cet/attempts/${drill}/check`, { n: 0, choice: 1 }]],
      'POST /cet/attempts/:id/finish': [['POST', `/cet/attempts/${paper}/finish`, {}]],
      'POST /reports/:id/retry': [['POST', `/reports/${interviewId}/retry`, {}]],
      'POST /interviews/:id/finish': [['POST', `/interviews/${live}/finish`, {}]],
      'POST /interviews': [['POST', '/interviews', { assignmentId: work, replace: true }]],
      'GET /resources/:id/file': [['GET', `/resources/${resourceId}/file`]],
      'POST /resources/:id/progress': [['POST', `/resources/${resourceId}/progress`, { completed: true }]],
      'GET /prep/psychometric/:id': [['GET', `/prep/psychometric/${pfId}`]],
      'GET /prep/essays/:id': [['GET', `/prep/essays/${essayId}`]],
      'POST /custom-tests/:id/start': [['POST', `/custom-tests/${customTestId}/start`, {}]],
      'PUT /custom-tests/:id/answers': [['PUT', `/custom-tests/${customTestId}/answers`, { answers: [0] }]],
      'GET /custom-tests/:id/result': [['GET', `/custom-tests/${customTestId}/result`]],
      'POST /custom-tests/:id/submit': [['POST', `/custom-tests/${customTestId}/submit`, { answers: [0] }]],
      'DELETE /auth/sessions/:id': [['DELETE', `/auth/sessions/${session}`]],
    };
    /** Ids that are not anybody's: topics and questions everyone shares, week numbers scoped by caller's institute, and reading news. */
    const shared = ['GET /cet/topics/:topicId', 'GET /learn/lessons/:topicId', 'POST /learn/lessons/:topicId/read', 'GET /practice/questions/:questionId/audio', 'POST /announcements/:id/read', 'PUT /teach/curriculum/:week', 'DELETE /teach/curriculum/:week'];
    const known = new Set([...Object.keys(staff), ...Object.keys(own), ...shared]);
    const missing = w.app.rules.filter((r) => !r.socket && r.path.includes(':') && ['staff', 'owner', 'account', 'learner'].includes(r.gate)).map((r) => `${r.method} ${r.path}`).filter((r) => !known.has(r));
    expect(missing).toEqual([]);

    /** Everything the institute and its people have, apart from when they were last seen. */
    const everything = async () => {
      const users = sql`(select user_id from members where institute_id = ${a.id} and user_id is not null)`;
      const rows = async (q: ReturnType<typeof sql>) => JSON.stringify(await w.db.many(q));
      return [
        await rows(sql`select * from institutes where id = ${a.id}`),
        await rows(sql`select * from members where institute_id = ${a.id} order by id`),
        await rows(sql`select * from batches where institute_id = ${a.id} order by id`),
        await rows(sql`select * from batch_staff where batch_id in (select id from batches where institute_id = ${a.id}) order by batch_id, member_id`),
        await rows(sql`select * from assignments where institute_id = ${a.id} order by id`),
        await rows(sql`select * from announcements where institute_id = ${a.id} order by id`),
        await rows(sql`select * from announcement_reads where user_id in ${users} order by announcement_id, user_id`),
        await rows(sql`select id, name, email, phone, password_hash, totp_secret, recovery_codes, disabled_at, platform_role from users where id in ${users} order by id`),
        await rows(sql`select * from user_tokens where user_id in ${users} order by id`),
        await rows(sql`select id, user_id, device_id from auth_sessions where user_id in ${users} order by id`),
        await rows(sql`select * from devices where user_id in ${users} order by id`),
        await rows(sql`select * from interviews where institute_id = ${a.id} order by id`),
        await rows(sql`select * from answer_marks where institute_id = ${a.id} order by id`),
        await rows(sql`select * from reports where institute_id = ${a.id} order by interview_id`),
        await rows(sql`select id, interview_id, body from report_comments where interview_id = ${interviewId} order by id`),
        await rows(sql`select id, status, attempt from jobs where key in (${interviewId}, ${live}) order by id`),
        await rows(sql`select * from field_reports where institute_id = ${a.id} order by id`),
        await rows(sql`select * from learner_ideas where user_id in ${users} order by id`),
        await rows(sql`select * from coach_sessions where user_id in ${users} order by id`),
        await rows(sql`select * from cet_attempts where user_id in ${users} order by id`),
        await rows(sql`select turn_id, ms from answer_sounds where interview_id = ${interviewId}`),
        await rows(sql`select * from institute_curriculum where institute_id = ${a.id} order by week`),
        await rows(sql`select id, title, kind, batch_id, download_locked from institute_resources where institute_id = ${a.id} order by id`),
        await rows(sql`select user_id, resource_id from resource_progress where user_id in ${users} order by user_id, resource_id`),
        await rows(sql`select id, text from institute_question_bank where institute_id = ${a.id} order by id`),
        await rows(sql`select id, title, status from teacher_tests where institute_id = ${a.id} order by id`),
        await rows(sql`select id, answers, finished_at from teacher_test_attempts where institute_id = ${a.id} order by id`),
        await rows(sql`select id, kind, overall from psychometric_attempts where user_id in ${users} order by id`),
        await rows(sql`select id, prompt_id, score from essay_attempts where user_id in ${users} order by id`),
        await rows(sql`select id, title, status from sponsorship_drives where institute_id = ${a.id} order by id`),
        await rows(sql`select user_id, drive_key, status from student_drive_tracks where user_id in ${users} order by user_id, drive_key`),
        await rows(sql`select id from audit_log where institute_id = ${a.id} order by id`),
      ];
    };

    const before = await everything();
    const intruders: Array<[string, Person, Record<string, Try[]>, string[]]> = [
      ['owner of another institute', b.owner, staff, ['', `?institute=${a.id}`]],
      ['teacher of another institute', outside.person, staff, ['', `?institute=${a.id}`]],
      ['teacher of other batches', limited.person, staff, ['']],
      ['student', two.person, staff, ['']],
      ['student of another institute', b.students[0]!.person, own, ['']],
      ['owner of the institute, on student pages', a.owner, own, ['']],
    ];
    for (const [name, person, tries, queries] of intruders) {
      for (const [route, list] of Object.entries(tries)) {
        for (const [method, path, body] of list) {
          for (const q of queries) {
            const r = await person.call(method, path + q, body);
            // A bulk change answers for the people it found: none.
            if (route === 'POST /teach/students/bulk' && r.status === 200) expect([name, route, r.body]).toEqual([name, route, { done: [], failed: [] }]);
            else expect([name, method, path + q, r.status]).toEqual([name, method, path + q, r.status === 403 ? 403 : 404]);
            expect(r.text).not.toMatch(/Student \d|Well done|ship floats/);
          }
        }
        w.s.limiter.clear();
      }
    }
    // The second student's own interview is theirs, but the first one's is not.
    for (const [method, path, body] of [...own['GET /interviews/:id']!, ...own['GET /reports/:id']!, ...own['POST /reports/:id/retry']!, ...own['DELETE /auth/sessions/:id']!]) {
      expect([path, (await two.person.call(method, path, body)).status]).toEqual([path, 404]);
    }
    expect((await one.person.post(`/interviews/${live}/finish`)).status).toBe(404);
    const after = await everything();
    before.forEach((x, i) => expect(after[i]).toBe(x));

    // The same requests from the people they belong to are understood, so none of the refusals above was about the request itself.
    for (const [person, tries] of [[one.person, { ...own, 'POST /interviews/:id/finish': [] }], [a.owner, staff]] as const) {
      await sound();
      for (const [route, list] of Object.entries(tries)) {
        for (const [method, path, body] of list) {
          const r = await person.call(method, path, body);
          expect([route, path, r.status, [200, 201, 409].includes(r.status) ? '' : r.text]).toEqual([route, path, r.status, '']);
        }
        w.s.limiter.clear();
      }
    }
  }, 90_000);
});

describe('people who have moved on', () => {
  it('leaves an old institute no power over someone who now belongs to another', async () => {
    const a = await makeInstitute(w, boss, { name: 'Former Academy' });
    const b = await makeInstitute(w, boss, { name: 'Present Academy', students: 0 });
    const teacher = await teacherOf(a.owner, 'moves@former.test', null);
    const s = a.students[0]!;
    await interview(s.person);
    expect((await a.owner.get('/teach/students')).body.students[0]).toMatchObject({ sessions: 1, average: 75 });

    await a.owner.post(`/teach/students/${s.id}/leave`);
    await a.owner.post(`/teach/staff/${teacher.id}/leave`);
    // Both join elsewhere with the account they have.
    const studentCode = (await b.owner.post('/teach/students', { batchId: b.batchId, people: [{ name: 'Student Moved' }] })).body.added[0].code;
    expect((await s.person.post('/join', { code: studentCode })).status).toBe(200);
    const ownerCode = (await b.owner.post('/teach/staff', { name: 'Second Owner', email: 'second@present.test', role: 'owner', batchIds: null })).body.joinCode;
    expect((await teacher.person.post('/join', { code: ownerCode })).status).toBe(200);

    const accounts = () => w.db.many(sql`select id, name, email, phone, password_hash from users where phone = ${`+91${s.phone}`} or email = 'moves@former.test' order by id`);
    const before = await accounts();
    expect(before).toHaveLength(2);
    for (const [method, path, body] of [
      ['PATCH', `/teach/students/${s.id}`, { phone: '9000000001' }], ['PATCH', `/teach/students/${s.id}`, { name: 'Someone Else' }],
      ['POST', `/teach/students/${s.id}/reset-password`, {}], ['POST', `/teach/students/${s.id}/sign-out`, {}], ['POST', `/teach/students/${s.id}/pause`, {}],
      ['POST', `/teach/students/${s.id}/restore`, {}],
      ['PATCH', `/teach/staff/${teacher.id}`, { email: 'thief@former.test' }], ['POST', `/teach/staff/${teacher.id}/reset-password`, {}], ['POST', `/teach/staff/${teacher.id}/sign-out`, {}],
      ['POST', `/teach/staff/${teacher.id}/restore`, {}],
    ] as const) expect([method, path, (await a.owner.call(method, path, body)).status]).toEqual([method, path, 409]);
    const bulk = (await a.owner.post('/teach/students/bulk', { ids: [s.id], action: 'reset-password' })).body;
    expect(bulk.done).toEqual([]);
    expect(bulk.failed).toHaveLength(1);
    expect(await accounts()).toEqual(before);
    expect((await s.person.get('/me')).body.me.institute.name).toBe('Present Academy');
    expect((await teacher.person.get('/teach/staff')).status).toBe(200);

    // Their results went with them, and so did where and when they sign in.
    const line = (await a.owner.get('/teach/students')).body.students.find((x: { id: string }) => x.id === s.id);
    expect(line).toMatchObject({ status: 'left', sessions: 0, average: null, lastActiveAt: null });
    const detail = (await a.owner.get(`/teach/students/${s.id}`)).body;
    expect([detail.interviews, detail.signedIn, detail.stats.sessions]).toEqual([[], [], 0]);
    expect((await a.owner.get('/teach/staff')).body.staff.find((x: { id: string }) => x.id === teacher.id).lastSignInAt).toBeNull();
    const now = (await b.owner.get('/teach/students')).body.students[0];
    expect(now).toMatchObject({ status: 'active', sessions: 1, average: 75 });
  });

  it('gives an institute no way into the account of someone who only asked to join, or who runs the platform', async () => {
    const a = await makeInstitute(w, boss, { name: 'Asking Academy', students: 0 });
    const { batch } = (await a.owner.post(`/teach/batches/${a.batchId}/link`, { action: 'open' })).body;
    const asker = await loner('Asker');
    expect((await asker.person.post('/join/class', { code: batch.joinCode })).status).toBe(200);
    const waiting = (await a.owner.get('/teach/students')).body.students[0].id as string;
    expect((await a.owner.post(`/teach/students/${waiting}/reset-password`)).status).toBe(409);
    expect((await a.owner.patch(`/teach/students/${waiting}`, { phone: '9000000002' })).status).toBe(409);
    expect((await a.owner.patch(`/teach/students/${waiting}`, { name: 'Tidied Name' })).status).toBe(200);
    expect(await w.db.one(sql`select name, phone from users where id = ${asker.id}`)).toEqual({ name: 'Asker', phone: null });

    const expert = await loner('Expert', 'reviewer');
    const code = (await a.owner.post('/teach/staff', { name: 'Expert', email: 'expert@asking.test', role: 'teacher', batchIds: null })).body.joinCode;
    expect((await expert.person.post('/join', { code })).status).toBe(200);
    const id = (await a.owner.get('/teach/staff')).body.staff.find((x: { name: string }) => x.name === 'Expert').id as string;
    expect((await a.owner.post(`/teach/staff/${id}/reset-password`)).status).toBe(403);
    expect((await a.owner.patch(`/teach/staff/${id}`, { email: 'mine@asking.test' })).status).toBe(403);
    expect((await a.owner.patch(`/teach/staff/${id}`, { batchIds: [] })).status).toBe(200);
    expect((await a.owner.post(`/teach/staff/${id}/leave`)).status).toBe(200);
  });

  it('keeps an institute from losing its only owner, and clears accounts nobody took in', async () => {
    const a = await makeInstitute(w, boss, { name: 'Lonely Academy' });
    const r = await a.owner.delete('/me', { password: PASSWORD });
    expect([r.status, r.body.error.message]).toEqual([409, 'You are the only owner of Lonely Academy. Add another owner under Staff first.']);

    const forgotten = await loner('Forgotten');
    const recent = await loner('Recent');
    const reviewer = await loner('Old reviewer', 'reviewer');
    await w.db.run(sql`update users set created_at = now() - interval '100 days', last_login_at = now() - interval '90 days' where id in (${forgotten.id}, ${reviewer.id})`);
    await w.db.run(sql`update users set created_at = now() - interval '100 days' where id = ${recent.id}`);
    await w.db.run(sql`update users set created_at = now() - interval '100 days', last_login_at = now() - interval '90 days' where phone = ${`+91${a.students[0]!.phone}`}`);
    await housekeeping(w.db);
    const left = await w.db.many<{ id: string }>(sql`select id from users where id in (${forgotten.id}, ${recent.id}, ${reviewer.id}) or phone = ${`+91${a.students[0]!.phone}`}`);
    expect(left).toHaveLength(3);
    expect(left.map((u) => u.id)).not.toContain(forgotten.id);
  });
});

describe('guessing', () => {
  it('locks out whoever guesses, not the owner of the account', async () => {
    const a = await makeInstitute(w, boss, { name: 'Guess Academy', students: 2 });
    const [one, two] = a.students as [(typeof a.students)[0], (typeof a.students)[0]];
    const guess = (p: Person, password = 'not the password') => p.signIn(one.phone, password);
    // Another student's browser is known too, but not for this account.
    for (let i = 0; i < 8; i++) expect((await guess(two.person)).status).toBe(401);
    expect((await guess(two.person)).status).toBe(429);
    expect((await guess(w.person(), PASSWORD)).status).toBe(429);
    const forged = w.person();
    forged.known = one.person.known.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    expect((await guess(forged, PASSWORD)).status).toBe(429);

    await one.person.post('/auth/logout');
    expect(one.person.cookie).toBe('');
    expect((await guess(one.person)).status).toBe(401);
    expect((await guess(one.person, PASSWORD)).body).toEqual({ next: 'home' });
    // Signing in there does not give the stranger new guesses.
    expect((await guess(two.person)).status).toBe(429);
    // The owner's own browser is not a way around the limit either.
    for (let i = 0; i < 8; i++) expect((await guess(one.person)).status).toBe(401);
    expect((await guess(one.person, PASSWORD)).status).toBe(429);
    // A link from the teacher opens the door again.
    const { resetToken } = (await a.owner.post(`/teach/students/${one.id}/reset-password`)).body;
    expect((await one.person.post('/auth/reset', { token: resetToken, password: PASSWORD })).body.next).toBe('home');
    await one.person.post('/auth/logout');
    expect((await guess(one.person, PASSWORD)).status).toBe(200);
    expect((await guess(w.person(), PASSWORD)).status).toBe(200);
  }, 30_000);

  it('stops one address from trying many accounts, and lets the people there carry on', async () => {
    const a = await makeInstitute(w, boss, { name: 'Shared Academy', students: 2 });
    const [one, two] = a.students as [(typeof a.students)[0], (typeof a.students)[0]];
    const { max } = LIMITS.wrongSignIn[0];
    for (let i = 0; i < max; i++) w.s.limiter.hit(`wrong:${one.person.ip}`, LIMITS.wrongSignIn);
    const same = (cookies: Person) => Object.assign(w.person(), { ip: one.person.ip, known: cookies.known });
    expect((await same(w.person()).signIn(two.phone)).status).toBe(429);
    expect((await same(one.person).signIn(one.phone)).status).toBe(200);
    expect((await w.person().signIn(two.phone)).status).toBe(200);
  });

  it('counts wrong passwords wherever one is asked for again', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Open Browser' });
    const { person, phone } = students[0]!;
    const change = (password: string) => person.patch('/me', { email: `new-${uuid().slice(0, 6)}@nerv.test`, password });
    for (let i = 0; i < 4; i++) expect((await change('not it')).body.error).toMatchObject({ code: 'validation', field: 'password' });
    for (let i = 0; i < 4; i++) expect((await person.delete('/me', { password: 'not it' })).status).toBe(400);
    expect((await change(PASSWORD)).status).toBe(429);
    expect((await person.post('/auth/password', { current: PASSWORD, password: 'another lantern 48' })).status).toBe(429);
    // It is not the sign-in count: the owner still gets in elsewhere, and signing in immediately signs out the old browser.
    const elsewhere = w.person();
    expect((await elsewhere.signIn(phone)).body).toEqual({ next: 'home' });
    expect((await person.get('/me')).body.me).toBeNull();
    expect((await elsewhere.post('/auth/sessions/end-others')).body.signedOut).toBe(0);
    await w.db.run(sql`update login_failures set locked_until = now() - interval '1 second'`);
    expect((await elsewhere.patch('/me', { email: 'really@nerv.test', password: PASSWORD })).status).toBe(200);
  });

  it('takes what no column can hold as the sender’s mistake, not as its own', async () => {
    const before = (await w.db.many(sql`select 1 as ok from server_errors`)).length;
    expect((await w.person().post('/auth/login', { login: 'a\u0000b@example.com', password: 'x' })).status).toBe(400);
    expect((await boss.get('/admin/questions/%00abc/history')).status).toBe(400);
    expect((await boss.get('/admin/log?action=%00')).status).toBe(400);
    expect((await boss.get('/admin/usage?from=0000-01-01&to=2026-01-01')).status).toBe(400);
    expect((await boss.post('/admin/questions/decide', { status: 'approved', items: [{ id: 'abc', version: 99_999_999_999 }] })).status).toBe(400);
    expect((await w.db.many(sql`select 1 as ok from server_errors`)).length).toBe(before);
  });

  it('asks for patience while the database is away, and does not try to write that down', async () => {
    const real = { one: w.db.one, run: w.db.run };
    let written = 0;
    w.db.one = async () => Promise.reject(Object.assign(new Error('connect ECONNREFUSED 10.0.0.2:5432'), { code: 'ECONNREFUSED' }));
    w.db.run = async () => (written++, 0);
    try {
      const r = await boss.get('/me');
      expect(r).toMatchObject({ status: 503, body: { error: { code: 'unavailable', retryable: true, retryAfterSeconds: 3 } } });
      expect(r.headers['retry-after']).toBe('3');
      expect(r.text).not.toContain('10.0.0.2');
      expect(written).toBe(0);
    } finally {
      Object.assign(w.db, real);
    }
    expect((await boss.get('/me')).status).toBe(200);
  });

  it('counts wrong codes for the account, however often the password is entered again', async () => {
    const admin = await w.admin();
    const email = (await admin.get('/me')).body.me.email as string;
    const { secret } = (await admin.post('/auth/totp/start', { password: PASSWORD })).body;
    const { recoveryCodes } = (await admin.post('/auth/totp/confirm', { code: codeAt(secret, currentStep()) })).body;
    const thief = w.person();
    const ticket = async () => (await thief.signIn(email)).body.ticket as string;
    const wrong = codeAt(secret, currentStep() + 50);
    let t = await ticket();
    for (let i = 0; i < 8; i++) {
      if (i === 5) t = await ticket();
      expect([i, (await thief.post('/auth/code', { ticket: t, code: wrong })).status]).toEqual([i, 401]);
    }
    const r = await thief.post('/auth/code', { ticket: await ticket(), code: recoveryCodes[0] });
    expect([r.status, r.body.error.message]).toEqual([429, 'Too many wrong codes. Try again in 5 minutes. If this was not you, change your password.']);
    await w.db.run(sql`update login_failures set locked_until = now() - interval '1 second'`);
    expect((await thief.post('/auth/code', { ticket: await ticket(), code: recoveryCodes[0] })).body).toEqual({ next: 'home' });
  });
});
