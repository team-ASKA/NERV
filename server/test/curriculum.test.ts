/** End-to-end tests for teacher curriculum customization, resources (ebooks/PDFs/question banks), and custom conducted tests. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COURSE_WEEKS, topicById } from '../../shared/learning.js';
import { makeInstitute, makeWorld, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());

describe('teacher curriculum, resources & custom tests', () => {
  it('lets a teacher customize curriculum weeks and reflects changes on the student course & home pages', async () => {
    const a = await makeInstitute(w, boss, { name: 'Maritime Academy' });
    const b = await makeInstitute(w, boss, { name: 'Other Maritime Academy' });
    const student = a.students[0]!.person;
    const realTopic = topicById(COURSE_WEEKS[0]!.topics[0]!)!;

    // Update Week 1 with custom title, summary, one built-in topic, and one custom topic
    const put = await a.owner.put('/teach/curriculum/1', {
      title: 'Deck Fundamentals & Ship Layout',
      summary: 'Read the hull diagram handbook before Friday.',
      benchmark: true,
      topics: [
        { id: realTopic.id, name: realTopic.name, round: realTopic.round },
        { id: 'custom.bridge-equipment', name: 'Bridge equipment walkthrough', round: 'core', custom: true },
      ],
    });
    expect(put.status).toBe(200);
    expect(put.body.week).toMatchObject({ week: 1, title: 'Deck Fundamentals & Ship Layout', customized: true, benchmark: true });

    // Owner of institute B trying ?institute=A only writes to institute B, never to A
    await b.owner.put(`/teach/curriculum/1?institute=${a.id}`, {
      title: 'Hijack Attempt', summary: '', benchmark: false, topics: [],
    });

    // Student A still sees institute A's updated week in /learn/course
    const course = await student.get('/learn/course');
    expect(course.status).toBe(200);
    const w1 = course.body.weeks.find((x: { week: number }) => x.week === 1);
    expect(w1).toMatchObject({
      title: 'Deck Fundamentals & Ship Layout',
      summary: 'Read the hull diagram handbook before Friday.',
      customized: true,
      benchmark: true,
    });
    expect(w1.topics.some((t: { id: string }) => t.id === realTopic.id)).toBe(true);
    expect(w1.customTopics).toEqual([{ id: 'custom.bridge-equipment', name: 'Bridge equipment walkthrough', round: 'core' }]);

    // Reset Week 1 restores the default title
    const del = await a.owner.delete('/teach/curriculum/1');
    expect(del.status).toBe(200);
    const afterReset = await student.get('/learn/course');
    const w1Reset = afterReset.body.weeks.find((x: { week: number }) => x.week === 1);
    expect(w1Reset.customized).toBe(false);
    expect(w1Reset.title).not.toBe('Deck Fundamentals & Ship Layout');
  });

  it('supports uploading PDFs/ebooks/question banks, streaming exact bytes to students, and blocking other institutes', async () => {
    const a = await makeInstitute(w, boss, { name: 'Alpha Marine' });
    const b = await makeInstitute(w, boss, { name: 'Beta Marine' });
    const studentA = a.students[0]!.person;
    const studentB = b.students[0]!.person;

    // Invalid PDF magic bytes rejected
    const bad = await a.owner.post('/teach/resources', {
      kind: 'pdf',
      title: 'Fake PDF',
      file: { name: 'fake.pdf', mimeType: 'application/pdf', dataBase64: Buffer.from('not a pdf').toString('base64') },
    });
    expect(bad.status).toBe(400);

    // Valid PDF upload succeeds
    const rawPdf = Buffer.from('%PDF-1.4\n%NERV test handbook\n%%EOF');
    const created = await a.owner.post('/teach/resources', {
      kind: 'ebook',
      title: 'IMU-CET Formula Ebook',
      description: 'Core Physics and Maths equations.',
      week: 2,
      file: { name: 'imu-cet-formulas.pdf', mimeType: 'application/pdf', dataBase64: rawPdf.toString('base64') },
    });
    expect(created.status).toBe(201);
    const resId = created.body.resource.id as string;
    expect(created.body.resource).toMatchObject({ kind: 'ebook', title: 'IMU-CET Formula Ebook', week: 2, hasFile: true, fileSize: rawPdf.length });

    // Student A sees it on /resources, /learn/course, and /learn, and downloads exact PDF bytes
    const listA = await studentA.get('/resources');
    expect(listA.status).toBe(200);
    expect(listA.body.resources).toHaveLength(1);
    const learnA = await studentA.get('/learn');
    expect(learnA.body.resourcesCount).toBe(1);

    const fileA = await studentA.get(`/resources/${resId}/file`);
    expect(fileA.status).toBe(200);
    expect(fileA.headers['content-type']).toContain('application/pdf');
    expect(fileA.text).toBe(rawPdf.toString('utf8'));

    // Student B from another institute cannot see or download it
    expect((await studentB.get('/resources')).body.resources).toEqual([]);
    expect((await studentB.get(`/resources/${resId}/file`)).status).toBe(404);
  });

  it('lets a teacher build a custom question bank + custom test, conduct it live, grade student attempts with negative marking, and review breakdowns', async () => {
    const a = await makeInstitute(w, boss, { name: 'Neptune Prep' });
    const student = a.students[0]!.person;

    // Add questions to institute question bank
    const bankAdd = await a.owner.post('/teach/question-bank', {
      questions: [
        { subject: 'maritime', topic: 'COLREGs', level: 2, text: 'Starboard sidelight colour is?', options: ['Red', 'Green', 'White', 'Yellow'], answer: 1, solution: 'Starboard is green; port is red.' },
        { subject: 'physics', topic: 'Optics', level: 1, text: 'Unit of power of a lens?', options: ['Dioptre', 'Watt', 'Tesla', 'Ohm'], answer: 0, solution: 'Power = 1 / f(m), measured in dioptres.' },
      ],
    });
    expect(bankAdd.status).toBe(201);
    expect(bankAdd.body.questions).toHaveLength(2);

    // Browse combined pool (includes both institute bank and built-in IMU-CET bank)
    const pool = await a.owner.get('/teach/custom-tests/pool?limit=30');
    expect(pool.status).toBe(200);
    expect(pool.body.questions.some((q: { source: string }) => q.source === 'institute')).toBe(true);
    expect(pool.body.questions.some((q: { source: string }) => q.source === 'cet')).toBe(true);

    // Create a draft test combining custom questions + auto-drawn CET physics questions
    const made = await a.owner.post('/teach/custom-tests', {
      title: 'Friday Maritime & Physics Quiz',
      description: 'No calculators allowed.',
      minutes: 15,
      wrong: 0.25,
      status: 'draft',
      questions: [
        { text: 'Starboard sidelight colour is?', options: ['Red', 'Green', 'White', 'Yellow'], answer: 1, solution: 'Starboard is green.' },
        { text: 'SI unit of pressure?', options: ['Newton', 'Pascal', 'Joule', 'Kelvin'], answer: 1, solution: 'N/m^2 = Pascal.' },
        { text: 'Port side is which direction facing forward?', options: ['Left', 'Right', 'Aft', 'Up'], answer: 0, solution: 'Port is left.' },
        { text: '1 nautical mile equals roughly?', options: ['1000 m', '1500 m', '1852 m', '2000 m'], answer: 2, solution: '1 NM = 1852 m.' },
      ],
      autoDraw: { physics: 2 },
    });
    expect(made.status).toBe(201);
    const testId = made.body.test.id as string;
    expect(made.body.test.questionCount).toBe(6);

    // Draft test is hidden from students
    expect((await student.get('/custom-tests')).body.tests).toEqual([]);

    // Teacher publishes the test live
    const live = await a.owner.patch(`/teach/custom-tests/${testId}`, { status: 'live' });
    expect(live.status).toBe(200);
    expect(live.body.test.status).toBe('live');

    // Student sees the live test on /custom-tests and /learn
    expect((await student.get('/custom-tests')).body.tests).toHaveLength(1);
    expect((await student.get('/learn')).body.liveTests).toHaveLength(1);

    // Student starts the test: right answers and solutions are NOT leaked while running
    const started = await student.post(`/custom-tests/${testId}/start`, {});
    expect(started.status).toBe(200);
    expect(started.body.questions).toHaveLength(6);
    expect(started.body.questions[0].right).toBeUndefined();
    expect(started.body.questions[0].solution).toBeUndefined();

    // Student saves answers: 2 right (Q1=1, Q2=1), 1 wrong (Q3=1), 3 blank
    const saved = await student.put(`/custom-tests/${testId}/answers`, { answers: [1, 1, 1, null, null, null] });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ saved: true, over: false });

    // Student submits: score = 2 - (1 * 0.25) = 1.75 / 6 => 29%
    const submitted = await student.post(`/custom-tests/${testId}/submit`, {});
    expect(submitted.status).toBe(200);
    expect(submitted.body.attempt).toMatchObject({
      rightCount: 2,
      wrongCount: 1,
      blankCount: 3,
      score: 1.75,
      percent: 29,
    });
    // Solutions and right answers are now revealed
    expect(submitted.body.questions[0].right).toBe(1);
    expect(submitted.body.questions[0].solution).toBe('Starboard is green.');

    // Teacher inspects test detail: sees student attempt and per-question accuracy
    const detail = await a.owner.get(`/teach/custom-tests/${testId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.test).toMatchObject({ attempts: 1, submitted: 1, avgPercent: 29 });
    expect(detail.body.attempts).toHaveLength(1);
    expect(detail.body.attempts[0]).toMatchObject({ score: 1.75, percent: 29, rightCount: 2, wrongCount: 1, blankCount: 3 });
    expect(detail.body.questionStats[0]).toMatchObject({ rightCount: 1, wrongCount: 0, accuracy: 100 });
    expect(detail.body.questionStats[2]).toMatchObject({ rightCount: 0, wrongCount: 1, accuracy: 0 });
  });
});
