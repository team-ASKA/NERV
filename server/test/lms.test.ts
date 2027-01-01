/** End-to-end integration tests for the 4 NERV LMS pillars:
 *  1. Chapter-wise PDF Notes & DPPs (watermark viewer headers, download lock, student progress)
 *  2. Written CBT Upgrade (bulk bank + diagram URL, rank/percentile, fair-play telemetry, sectional timers)
 *  3. Psychometric (16PF & SJT) + 300-Word Essay Grading + Teacher Prep Overview
 *  4. Sponsorship Drive Calendar + Student Application Tracker + Batch Funnel
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PF_QUESTIONS, SJT_SCENARIOS } from '../../shared/psychometric.js';
import { makeInstitute, makeWorld, type Person, type World } from './harness.js';

let w: World;
let boss: Person;

beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);

afterAll(() => w.close());

describe('NERV full LMS suite', () => {
  it('supports chapter-wise DPPs, download lock, inline SAMEORIGIN PDF framing, and student completion progress', async () => {
    const inst = await makeInstitute(w, boss, { name: 'Maritime LMS Academy', students: 2 });
    const [s1] = inst.students as [(typeof inst.students)[0], (typeof inst.students)[0]];
    const pdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF').toString('base64');

    const created = await inst.owner.post('/teach/resources', {
      kind: 'dpp',
      title: 'DPP 01 — Kinematics & Projectile Motion',
      subject: 'physics',
      chapter: 'Ch 02: Kinematics',
      downloadLocked: true,
      batchId: inst.batchId,
      file: { name: 'kinematics-dpp.pdf', mimeType: 'application/pdf', dataBase64: pdfBase64 },
    });
    expect(created.status).toBe(201);
    const resId = created.body.resource.id as string;
    expect(created.body.resource).toMatchObject({
      kind: 'dpp',
      subject: 'physics',
      chapter: 'Ch 02: Kinematics',
      downloadLocked: true,
    });

    // Student sees resource with metadata & inline SAMEORIGIN headers for watermarked modal viewer
    const list1 = await s1.person.get('/resources');
    expect(list1.status).toBe(200);
    const item1 = list1.body.resources.find((r: { id: string }) => r.id === resId);
    expect(item1).toMatchObject({ kind: 'dpp', subject: 'physics', chapter: 'Ch 02: Kinematics', downloadLocked: true, completed: false });

    const fileRes = await s1.person.get(`/resources/${resId}/file`);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(fileRes.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(fileRes.headers['content-disposition']).toContain('inline');

    // Student marks DPP completed, teacher sees completedCount = 1 and can toggle lock off
    const prog = await s1.person.post(`/resources/${resId}/progress`, { completed: true });
    expect(prog.status).toBe(200);
    expect(prog.body).toEqual({ completed: true });

    const cur = await inst.owner.get('/teach/curriculum');
    const teacherRes = cur.body.resources.find((r: { id: string }) => r.id === resId);
    expect(teacherRes.completedCount).toBe(1);

    const unlocked = await inst.owner.patch(`/teach/resources/${resId}`, { downloadLocked: false });
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.resource.downloadLocked).toBe(false);
  });

  it('tracks institute rank, percentile, fair-play telemetry, and bulk diagram MCQs on written tests', async () => {
    const inst = await makeInstitute(w, boss, { name: 'CBT Rank Academy', students: 2 });
    const [s1, s2] = inst.students as [(typeof inst.students)[0], (typeof inst.students)[0]];

    // Bulk upload into question bank with LaTeX and diagram URL
    const bulk = await inst.owner.post('/teach/question-bank', {
      questions: [
        {
          subject: 'physics',
          topic: 'Optics',
          level: 2,
          text: 'Find focal length using $\\frac{1}{f} = \\frac{1}{v} - \\frac{1}{u}$ for $u = -20$ cm, $v = 20$ cm.',
          options: ['10 cm', '20 cm', '40 cm', '5 cm'],
          answer: 0,
          solution: '$\\frac{1}{f} = \\frac{1}{20} + \\frac{1}{20} = \\frac{1}{10} \\Rightarrow f = 10$ cm.',
          imageUrl: 'https://example.com/lens-diagram.png',
        },
      ],
    });
    expect(bulk.status).toBe(201);
    expect(bulk.body.questions[0].imageUrl).toBe('https://example.com/lens-diagram.png');

    // Create a proctored live custom test with 2 questions
    const made = await inst.owner.post('/teach/custom-tests', {
      title: 'Physics & Maritime CBT',
      batchId: inst.batchId,
      minutes: 15,
      wrong: 0.25,
      proctored: true,
      status: 'live',
      questions: [
        { text: 'SI unit of force?', options: ['Newton', 'Joule', 'Watt', 'Tesla'], answer: 0, solution: 'Force is in Newtons.' },
        { text: 'Port side of a ship is?', options: ['Right', 'Left', 'Bow', 'Stern'], answer: 1, solution: 'Port is left facing forward.' },
      ],
    });
    expect(made.status).toBe(201);
    const testId = made.body.test.id as string;

    // Student 1 scores 100% cleanly; Student 2 scores 50% with tab switches
    await s1.person.post(`/custom-tests/${testId}/start`, {});
    const sub1 = await s1.person.post(`/custom-tests/${testId}/submit`, {
      answers: [0, 1],
      fairPlay: { tabSwitches: 0, focusLosses: 0, fullscreenExits: 0 },
    });
    expect(sub1.status).toBe(200);
    expect(sub1.body.attempt.percent).toBe(100);

    await s2.person.post(`/custom-tests/${testId}/start`, {});
    const sub2 = await s2.person.post(`/custom-tests/${testId}/submit`, {
      answers: [0, 0],
      fairPlay: { tabSwitches: 3, focusLosses: 2, fullscreenExits: 1 },
    });
    expect(sub2.status).toBe(200);

    // Check standing (rank 1 vs rank 2) and teacher detail fair-play telemetry
    const res1 = await s1.person.get(`/custom-tests/${testId}/result`);
    expect(res1.status).toBe(200);
    expect(res1.body.standing).toMatchObject({ rank: 1, total: 2, percentile: 100 });

    const res2 = await s2.person.get(`/custom-tests/${testId}/result`);
    expect(res2.body.standing).toMatchObject({ rank: 2, total: 2 });

    const teacherDetail = await inst.owner.get(`/teach/custom-tests/${testId}`);
    expect(teacherDetail.status).toBe(200);
    expect(teacherDetail.body.test.proctored).toBe(true);
    const row2 = teacherDetail.body.attempts.find((a: { memberId: string }) => a.memberId === s2.id);
    expect(row2.fairPlay).toMatchObject({ tabSwitches: 3, focusLosses: 2, fullscreenExits: 1 });
    expect(row2.rank).toBe(2);

    // Built-in CET paper exposes sectional timers & saves fair-play + standing
    const cetHome = await s1.person.get('/cet');
    const geims = cetHome.body.papers.find((p: { id: string }) => p.id === 'great-eastern');
    expect(geims.sections?.length).toBeGreaterThanOrEqual(4);
  });

  it('runs 16PF, SJT, 300-word essays, and sponsorship drives end-to-end across student & teacher views', async () => {
    const inst = await makeInstitute(w, boss, { name: 'Deck Officer Academy', students: 1 });
    const s1 = inst.students[0]!;

    // 16PF submission
    const pfAnswers = Object.fromEntries(PF_QUESTIONS.map((q) => [q.id, q.desirability ? 3 : q.reverse ? 2 : 4]));
    const pfRes = await s1.person.post('/prep/psychometric', { kind: '16pf', answers: pfAnswers });
    expect(pfRes.status).toBe(201);
    expect(pfRes.body.attempt.kind).toBe('16pf');
    expect(pfRes.body.attempt.desirabilityFlag).toBe(false);
    expect(pfRes.body.attempt.overall).toBeGreaterThan(50);

    // SJT submission
    const sjtAnswers = Object.fromEntries(SJT_SCENARIOS.map((s) => [s.id, [...s.options].sort((a, b) => b.points - a.points)[0]!.id]));
    const sjtRes = await s1.person.post('/prep/psychometric', { kind: 'sjt', answers: sjtAnswers });
    expect(sjtRes.status).toBe(201);
    expect(sjtRes.body.attempt.overall).toBe(100);

    // 300-word Essay submission
    const essayBody = [
      'I want to serve in the Merchant Navy because I admire disciplined watchkeeping, international teamwork, and the responsibility of moving global trade safely across oceans. Over ninety percent of international cargo travels by vessel, and deck officers carry real accountability for the safety of their crew, ship, and marine environment.',
      'During school and hostel life, I learnt to handle pressure calmly, work with teammates from different states, and follow checklists with precision. Whether leading a school science lab or organising team drills, I observed that honest communication and preparation prevent avoidable accidents. On board a vessel, following SOLAS, MARPOL, and COLREGs without shortcuts is not optional.',
      'I understand clearly that life at sea involves long contracts away from family, irregular watchkeeping hours, and changing weather conditions. My family supports this decision fully, and I have built steady fitness and study habits to stay resilient during pre-sea DNS training. My immediate goal is to graduate with strong fundamentals, earn my Second Mate Certificate of Competency, and become a reliable safety-first officer.',
    ].join('\n\n');
    const essayRes = await s1.person.post('/prep/essays', {
      promptId: 'ae-why-sea',
      company: 'Anglo-Eastern',
      body: essayBody,
      durationSec: 420,
      pasted: false,
    });
    expect(essayRes.status).toBe(201);
    expect(essayRes.body.attempt.score).toBeGreaterThan(60);
    expect(essayRes.body.attempt.wordCount).toBeGreaterThan(150);

    // Teacher Prep Overview sees all attempts
    const prepOv = await inst.owner.get('/teach/prep/overview');
    expect(prepOv.status).toBe(200);
    expect(prepOv.body.psychometric).toHaveLength(2);
    expect(prepOv.body.essays).toHaveLength(1);
    expect(prepOv.body.essays[0].pasted).toBe(false);

    // Teacher posts custom institute sponsorship drive & student tracks both curated and custom drives
    const customDrive = await inst.owner.post('/teach/drives', {
      companyId: 'anglo-eastern',
      title: 'Anglo-Eastern DNS Special Batch',
      intake: 'August 2027',
      programme: 'DNS',
      status: 'open',
      closesOn: '2027-06-15',
      eligibility: '60% PCM, IMU-CET mandatory',
      applyUrl: 'https://www.angloeasterncollege.com/',
    });
    expect(customDrive.status).toBe(201);
    const customKey = `inst:${customDrive.body.id as string}`;

    const drivesForStudent = await s1.person.get('/drives');
    expect(drivesForStudent.status).toBe(200);
    expect(drivesForStudent.body.drives.some((d: { key: string }) => d.key === customKey)).toBe(true);
    expect(drivesForStudent.body.drives.length).toBeGreaterThanOrEqual(16);

    const tracked = await s1.person.put('/drives/track', {
      driveKey: customKey,
      status: 'applied',
      notes: 'Submitted form + paid fee',
    });
    expect(tracked.status).toBe(200);

    // Teacher drive funnel shows applied = 1 and student detail exposes prep section
    const teachDrives = await inst.owner.get('/teach/drives');
    expect(teachDrives.status).toBe(200);
    const funnelItem = teachDrives.body.funnel.find((f: { driveKey: string }) => f.driveKey === customKey);
    expect(funnelItem).toMatchObject({ applied: 1 });

    const detail = await inst.owner.get(`/teach/students/${s1.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.prep.psychometric).toHaveLength(2);
    expect(detail.body.prep.essays).toHaveLength(1);
    expect(detail.body.prep.drives).toHaveLength(1);
    expect(detail.body.prep.drives[0].status).toBe('applied');
  });
});
