import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../db/index.js';
import { codeAt, currentStep } from '../auth/totp.js';
import { PASSWORD, day, makeInstitute, makeWorld, type Person, type World } from './harness.js';

let w: World;
let boss: Person;
beforeAll(async () => {
  w = await makeWorld();
  boss = await w.admin();
}, 60_000);
afterAll(() => w.close());

describe('the door', () => {
  it('answers health checks and refuses everything else to strangers', async () => {
    const s = w.person();
    expect((await s.get('/healthz')).body).toEqual({ ok: true });
    expect((await s.get('/readyz')).body).toEqual({ ok: true });
    expect((await s.get('/me')).body.me).toBeNull();
    for (const p of ['/learn', '/practice', '/interviews', '/teach/overview', '/admin/overview', '/devices']) {
      const r = await s.get(p);
      expect([p, r.status, r.body.error.code]).toEqual([p, 401, 'unauthorized']);
    }
    expect((await s.get('/nothing-here')).status).toBe(404);
  });

  it('sends security headers and never caches an answer', async () => {
    const r = await w.person().get('/me');
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    // Played or drawn from the page's own memory: the sound of an answer, and the parts of an interviewer's face.
    // Of scripts only a thread may start that way, and WebAssembly is allowed, never text made into code.
    const rules = (r.headers['content-security-policy'] as string).split(';').map((x) => x.trim());
    expect(rules.filter((x) => /unsafe|blob:/.test(x))).toEqual([
      "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:", "img-src 'self' data: blob:", "media-src 'self' blob:", expect.stringMatching(/^connect-src 'self' blob: wss?:/),
    ]);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-request-id']).toBeTruthy();
  });

  it('serves the site: pages are asked for again every time, built files are kept', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nerv-site-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>NERV</title>');
    writeFileSync(join(dir, 'assets', 'app-1234.js'), 'export {};');
    writeFileSync(join(dir, 'assets', 'expression.worker-Ab_1.js'), 'export {};');
    const site = await makeWorld({ STATIC_DIR: dir });
    const ask = (method: 'GET' | 'HEAD', url: string) => site.app.inject({ method, url });
    for (const url of ['/', '/teach/students', '/join']) {
      const page = await ask('GET', url);
      expect([url, page.statusCode, page.headers['cache-control']]).toEqual([url, 200, 'no-cache']);
      expect(page.payload).toContain('NERV');
      expect((await ask('HEAD', url)).statusCode).toBe(200);
    }
    expect((await ask('GET', '/assets/app-1234.js')).headers['cache-control']).toContain('immutable');
    // The thread that reads a face can reach nothing but this site's own files.
    const reader = (await ask('GET', '/assets/expression.worker-Ab_1.js')).headers['content-security-policy'] as string;
    expect(reader).toBe("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
    for (const url of ['/', '/assets/app-1234.js', '/expression.worker-x.js/', '/join?x=/expression.worker-x.js']) expect((await ask('GET', url)).headers['content-security-policy']).toContain("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src");
    // Files of an older version, and tricks with the path, are simply not there.
    for (const url of ['/assets/app-0000.js', '/assets/', '/../package.json', '/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '/.env', '/api/v1/none']) {
      const r = await ask('GET', url);
      expect([url, /"name"|"scripts"/.test(r.payload)]).toEqual([url, false]);
      if (/\.[a-z]+$|^\/api/.test(url)) expect([url, r.statusCode]).toEqual([url, 404]);
    }
    expect(await site.db.many(sql`select 1 from server_errors`)).toHaveLength(0);
    await site.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('refuses changes that come from another site, or in a form', async () => {
    const other = await boss.call('POST', '/auth/sessions/end-others', {}, { origin: 'https://evil.example' });
    expect(other.status).toBe(403);
    const none = await w.app.inject({ method: 'POST', url: '/api/v1/auth/sessions/end-others', headers: { cookie: boss.cookie }, payload: {} });
    expect(none.statusCode).toBe(403);
    const form = await w.app.inject({
      method: 'POST', url: '/api/v1/auth/logout', headers: { cookie: boss.cookie, origin: 'http://localhost:5173', 'content-type': 'application/x-www-form-urlencoded' }, payload: 'a=1',
    });
    expect(form.statusCode).toBe(400);
    expect((await boss.get('/me')).body.me.platformAdmin).toBe(true);
  });

  it('says the same thing for a wrong password and an unknown account, then locks', async () => {
    const p = w.person();
    const a = await p.signIn('nobody@nowhere.test');
    const { email } = (await boss.get('/me')).body.me;
    const b = await p.signIn(email, 'not the password');
    expect([a.status, a.body]).toEqual([b.status, b.body]);
    for (let i = 0; i < 7; i++) await p.signIn('9123456780', 'wrong');
    expect((await p.signIn('9123456780', 'wrong')).status).toBe(401);
    const locked = await p.signIn('9123456780', 'wrong');
    expect(locked.status).toBe(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(200);
  });

  it('gives a readable error for bad input and hides the inside of the server', async () => {
    const r = await w.person().post('/auth/login', { login: 'x' });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({ code: 'validation', field: 'password' });
    expect(JSON.stringify(r.body)).not.toMatch(/stack|node_modules|schema/);
  });
});

describe('accounts', () => {
  it('lets a person sign in by phone or email, list and end sessions, and change the password', async () => {
    const { students } = await makeInstitute(w, boss, { name: 'Signing Academy' });
    const { person, phone } = students[0]!;
    const second = w.person();
    expect((await second.signIn(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`)).body).toEqual({ next: 'home' });
    const list = (await second.get('/auth/sessions')).body.sessions;
    expect(list).toHaveLength(2);
    expect(list.filter((x: { current: boolean }) => x.current)).toHaveLength(1);
    expect(list[0].what).toBe('Chrome on Android');
    expect((await second.post('/auth/password', { current: 'wrong', password: 'another good phrase 9' })).body.error.field).toBe('current');
    expect((await second.post('/auth/password', { current: PASSWORD, password: '12345678' })).status).toBe(400);
    expect((await second.post('/auth/password', { current: PASSWORD, password: 'another good phrase 9' })).body).toEqual({ signedOut: 1 });
    expect((await person.get('/learn')).status).toBe(401);
    expect((await second.post('/auth/logout')).status).toBe(200);
    expect(second.cookie).toBe('');
  });

  it('resets a password by a link that works once, from a teacher or by email', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Reset Academy' });
    const { person, id, phone } = students[0]!;
    const { resetToken } = (await owner.post(`/teach/students/${id}/reset-password`)).body;
    const p = w.person();
    expect((await p.post('/auth/reset/check', { token: resetToken })).body.name).toBe('Student 1');
    expect((await p.post('/auth/reset', { token: resetToken, password: 'brand new phrase 81' })).body.next).toBe('home');
    expect((await p.post('/auth/reset', { token: resetToken, password: 'brand new phrase 82' })).status).toBe(400);
    expect((await person.get('/me')).body.me).toBeNull();
    expect((await w.person().signIn(phone)).status).toBe(401);

    const before = w.mails.length;
    const known = await w.person().post('/auth/forgot', { login: 'owner@resetacademy.test' });
    const unknown = await w.person().post('/auth/forgot', { login: 'nobody@resetacademy.test' });
    expect(known.body).toEqual(unknown.body);
    for (let i = 0; i < 100 && w.mails.length === before; i++) await new Promise((r) => setTimeout(r, 10));
    expect(w.mails).toHaveLength(before + 1);
    const token = /reset#(\S+)/.exec(w.mails[before]!.text)![1]!;
    expect((await w.person().post('/auth/reset', { token, password: 'brand new phrase 83' })).body.next).toBe('home');
  });

  it('asks for a second factor once it is set up, and accepts each code once', async () => {
    const admin = await w.admin();
    const email = (await admin.get('/me')).body.me.email as string;
    const { secret } = (await admin.post('/auth/totp/start', { password: PASSWORD })).body;
    const now = codeAt(secret, currentStep());
    const { recoveryCodes } = (await admin.post('/auth/totp/confirm', { code: now })).body;
    expect(recoveryCodes).toHaveLength(10);
    const p = w.person();
    const first = (await p.signIn(email)).body;
    expect(first.next).toBe('code');
    expect((await p.get('/admin/overview')).status).toBe(401);
    // The code used to set it up cannot be used again.
    expect((await p.post('/auth/code', { ticket: first.ticket, code: now })).status).toBe(401);
    expect((await p.post('/auth/code', { ticket: first.ticket, code: recoveryCodes[0] })).body.next).toBe('home');
    expect((await p.get('/admin/overview')).status).toBe(200);
    const again = (await w.person().signIn(email)).body;
    expect((await w.person().post('/auth/code', { ticket: again.ticket, code: recoveryCodes[0] })).status).toBe(401);
  });
});

describe('joining', () => {
  it('uses a personal link once, only for the person it was made for', async () => {
    const { owner, batchId } = await makeInstitute(w, boss, { name: 'Join Academy', students: 0 });
    const add = (await owner.post('/teach/students', { batchId, people: [{ name: 'Asha Rao', phone: '98765 43210', guardianName: 'Mrs Rao', guardianContact: '9000000001' }] })).body;
    const code = add.added[0].code as string;
    const p = w.person();
    const seen = (await p.post('/join/check', { code: code.toLowerCase() })).body;
    expect(seen).toMatchObject({ institute: 'Join Academy', name: 'Asha Rao', hasAccount: false, batch: { name: 'January' } });
    expect(seen.phone).not.toContain('98765');
    expect((await p.post('/join', { code, password: 'asha rao 1' })).status).toBe(400); // contains the name
    expect((await p.post('/join', { code, password: PASSWORD })).body).toEqual({ joined: true, role: 'student' });
    expect((await w.person().post('/join/check', { code })).status).toBe(400);
    expect((await w.person().post('/join', { code, password: PASSWORD })).status).toBe(400);
    expect(JSON.stringify((await owner.get('/teach/students')).body)).not.toContain(code);
    // Already in: a second institute's link does not move them.
    const me = (await p.get('/me')).body.me;
    expect(me).toMatchObject({ role: 'student', course: 'dns', week: 2, consentStatus: 'needed', needsDevice: true });
  });

  it('puts class link sign-ups in a queue, matches the roster, and lets nobody practise before approval', async () => {
    const { owner, batchId } = await makeInstitute(w, boss, { name: 'Class Academy', students: 0 });
    await owner.post('/teach/students', { batchId, people: [{ name: 'Listed Student', phone: '9111111111', rollNo: 'L1' }] });
    const { joinCode } = (await owner.post(`/teach/batches/${batchId}/link`, { action: 'open' })).body.batch;
    const listed = w.person();
    const stranger = w.person();
    expect((await listed.post('/join/class/check', { code: joinCode })).body).toMatchObject({ institute: 'Class Academy', batch: 'January' });
    expect((await listed.post('/join/class', { code: joinCode, name: 'Listed S', phone: '9111111111', password: PASSWORD })).body).toEqual({ requested: true });
    await stranger.post('/join/class', { code: joinCode, name: 'New Person', phone: '9222222222', rollNo: 'N1', password: PASSWORD });
    expect((await stranger.get('/practice')).body.error.code).toBe('no_access');

    const rows = (await owner.get('/teach/students')).body.students as Array<{ id: string; status: string; name: string; request: { listed: boolean } | null }>;
    expect(rows.map((r) => r.status)).toEqual(['requested', 'requested']);
    expect(rows.find((r) => r.name === 'Listed Student')!.request!.listed).toBe(true);
    const over = (await owner.get('/teach/overview')).body;
    expect(over.attention.map((a: { reason: string }) => a.reason)).toEqual(['approve', 'approve']);
    const bulk = (await owner.post('/teach/students/bulk', { ids: rows.map((r) => r.id), action: 'approve' })).body;
    expect(bulk.failed).toEqual([]);
    expect(bulk.done).toHaveLength(2);
    expect((await stranger.get('/practice')).body.error.code).toBe('consent_required');
    const after = (await owner.get('/teach/students')).body.students;
    expect(after.map((r: { rollNo: string }) => r.rollNo).sort()).toEqual(['L1', 'N1']);

    await owner.post(`/teach/batches/${batchId}/link`, { action: 'close' });
    expect((await w.person().post('/join/class/check', { code: joinCode })).status).toBe(400);
  });

  it('gives a phone number back when the person who asked with it is turned down', async () => {
    const { owner, batchId } = await makeInstitute(w, boss, { name: 'Prank Academy', students: 0 });
    const added = (await owner.post('/teach/students', { batchId, people: [{ name: 'Real Student', phone: '9333300001' }] })).body.added[0];
    const { joinCode } = (await owner.post(`/teach/batches/${batchId}/link`, { action: 'open' })).body.batch;
    const waiting = async () => ((await owner.get('/teach/students')).body.students as Array<{ id: string; status: string }>).filter((r) => r.status === 'requested');
    // Somebody else signs up with a classmate's number, and with one that is on no list.
    const prank = w.person();
    await prank.post('/join/class', { code: joinCode, name: 'Not Them', phone: '9333300001', password: PASSWORD });
    await w.person().post('/join/class', { code: joinCode, name: 'Nobody', phone: '9444400001', password: PASSWORD });
    expect((await w.person().post('/join', { code: added.code, password: PASSWORD })).status).toBe(400);
    for (const r of await waiting()) expect((await owner.post(`/teach/students/${r.id}/reject`)).status).toBe(200);
    expect(await waiting()).toEqual([]);
    expect((await prank.get('/me')).body.me).toBeNull();
    expect((await w.person().signIn('9333300001')).status).toBe(401);

    // The link the teacher sent works for the person it was sent to, with their own number.
    const real = w.person();
    expect((await real.post('/join', { code: added.code, password: PASSWORD })).body).toEqual({ joined: true, role: 'student' });
    expect((await real.get('/me')).body.me).toMatchObject({ name: 'Real Student', memberStatus: 'active' });
    const log = (await owner.get('/teach/log')).body.items as Array<{ action: string; by: string; studentId: string | null }>;
    expect(log.filter((l) => l.action === 'member.requested').map((l) => l.by)).toEqual(['Someone', 'Someone']);
    // Nobody is there any more to open a page about.
    expect(log.filter((l) => l.action === 'member.reject').map((l) => l.studentId).sort()).toEqual([added.id, null].sort());

    // Someone who was somewhere before keeps their account and their reports.
    const old = await makeInstitute(w, boss, { name: 'Earlier Academy' });
    await old.owner.post(`/teach/students/${old.students[0]!.id}/leave`);
    expect((await old.students[0]!.person.post('/join/class', { code: joinCode, name: 'Comes Back' })).body).toEqual({ requested: true });
    await owner.post(`/teach/students/${(await waiting())[0]!.id}/reject`);
    expect((await old.students[0]!.person.get('/me')).body.me).toMatchObject({ role: null });
  });

  it('lets only one of two teachers decide, and copes with a batch that is gone', async () => {
    const { owner, batchId } = await makeInstitute(w, boss, { name: 'Two Deciders', students: 0 });
    const spare = (await owner.post('/teach/batches', { name: 'Spare', course: 'gme', startsOn: day(5) })).body.batch.id as string;
    const link = async (id: string) => (await owner.post(`/teach/batches/${id}/link`, { action: 'open' })).body.batch.joinCode as string;
    const asks = w.person();
    await asks.post('/join/class', { code: await link(batchId), name: 'Quick One', phone: '9555500001', password: PASSWORD });
    const id = (await owner.get('/teach/students')).body.students[0].id as string;
    const answers = await Promise.all([owner.post(`/teach/students/${id}/approve`), owner.post(`/teach/students/${id}/reject`), owner.post(`/teach/students/${id}/approve`)]);
    expect(answers.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await asks.get('/me')).body.me?.memberStatus ?? null).toBe(answers[1]!.status === 200 ? null : 'active');

    await owner.post('/teach/students', { batchId: null, people: [{ name: 'No Batch', phone: '9666600001' }] });
    await w.person().post('/join/class', { code: await link(spare), name: 'No Batch', phone: '9666600001', password: PASSWORD });
    expect((await owner.delete(`/teach/batches/${spare}`)).status).toBe(200);
    const left = ((await owner.get('/teach/students')).body.students as Array<{ id: string; status: string }>).find((r) => r.status === 'requested')!;
    expect((await owner.post(`/teach/students/${left.id}/approve`)).status).toBe(200);
    expect((await owner.get(`/teach/students/${left.id}`)).body.student).toMatchObject({ status: 'active', batchId: null });
  });

  it('asks everyone again when the wording they agreed to has changed', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Wording Academy', students: 2 });
    const [adult, minor] = students as [(typeof students)[0], (typeof students)[0]];
    expect((await adult.person.get('/practice')).status).toBe(200);
    await w.db.run(sql`update members set consent_status = 'guardian_confirmed', guardian_name = 'Parent' where id = ${minor.id}`);
    expect((await minor.person.get('/practice')).status).toBe(200);
    await w.db.run(sql`update members set consent_version = 'an earlier one' where id in (${adult.id}, ${minor.id})`);

    for (const s of [adult, minor]) {
      expect((await s.person.get('/me')).body.me).toMatchObject({ consentStatus: 'needed', consentAgain: true, block: { code: 'consent_required' } });
      expect((await s.person.get('/practice')).body.error.code).toBe('consent_required');
      expect((await owner.get(`/teach/students/${s.id}`)).body.student).toMatchObject({ consent: 'needed', consentAt: null });
    }
    expect((await adult.person.post('/consent', { agreed: true, adult: true })).body).toEqual({ status: 'self' });
    expect((await adult.person.get('/me')).body.me).toMatchObject({ consentStatus: 'self', consentAgain: false });
    expect((await adult.person.get('/practice')).status).toBe(200);
    // Someone under 18 needs a new form, and cannot turn into an adult on the way.
    expect((await minor.person.post('/consent', { agreed: true, adult: true })).status).toBe(409);
    expect((await owner.post(`/teach/students/${minor.id}/confirm-guardian`)).status).toBe(409);
    expect((await minor.person.post('/consent', { agreed: true, adult: false, guardianName: 'Parent', guardianContact: '9999999999' })).body).toEqual({ status: 'guardian_pending' });
    expect((await owner.post(`/teach/students/${minor.id}/confirm-guardian`)).status).toBe(200);
    expect((await minor.person.get('/practice')).status).toBe(200);
  });

  it('requires a guardian for under-18s, confirmed by staff', async () => {
    const { owner, batchId } = await makeInstitute(w, boss, { name: 'Minor Academy', students: 0 });
    const { added } = (await owner.post('/teach/students', { batchId, people: [{ name: 'Young One', phone: '9333333333' }] })).body;
    const p = w.person();
    await p.post('/join', { code: added[0].code, password: PASSWORD });
    expect((await p.post('/consent', { agreed: true, adult: false })).status).toBe(400);
    expect((await p.post('/consent', { agreed: true, adult: false, guardianName: 'Parent', guardianContact: '9999999999' })).body.status).toBe('guardian_pending');
    expect((await p.post('/consent', { agreed: true, adult: true })).status).toBe(409);
    expect((await p.get('/practice')).body.error.code).toBe('consent_required');
    await owner.post(`/teach/students/${added[0].id}/confirm-guardian`);
    expect((await p.get('/practice')).body.error.code).toBe('device_required');
    await p.device();
    expect((await p.get('/practice')).status).toBe(200);
  });
});

describe('the roster', () => {
  it('previews an import, reports each bad row, and holds the seat limit', async () => {
    const { owner, batchId } = await makeInstitute(w, boss, { name: 'Import Academy', students: 0, seats: 3 });
    const people = [
      { name: 'One', phone: '9400000001', rollNo: '1' }, { name: 'Two', phone: '9400000001' }, { name: '', phone: '9400000003' },
      { name: 'Four', phone: '12' }, { name: 'Five', email: 'five@x.test', course: 'gme' }, { name: 'Six', course: 'space' },
    ];
    const dry = (await owner.post('/teach/students', { batchId, people, dryRun: true })).body;
    expect(dry.added.map((a: { row: number }) => a.row)).toEqual([1, 5]);
    expect(dry.skipped.map((a: { row: number }) => a.row)).toEqual([2, 3, 4, 6]);
    expect((await owner.get('/teach/students')).body.students).toHaveLength(0);
    expect((await owner.post('/teach/students', { batchId, people })).status).toBe(201);
    const full = await owner.post('/teach/students', { batchId, people: [{ name: 'Seven' }, { name: 'Eight' }] });
    expect(full.body.error.message).toBe('You have 1 place left out of 3.');
    const csv = await owner.get('/teach/students/export');
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.split('\r\n').length).toBeGreaterThan(2);
  });

  it('edits, pauses, resumes and removes a student, with immediate effect and a timeline', async () => {
    const { owner, students, batchId } = await makeInstitute(w, boss, { name: 'Edit Academy', students: 2 });
    const [a, b] = students as [typeof students[0], typeof students[0]];
    expect((await owner.patch(`/teach/students/${a!.id}`, { rollNo: 'r2' })).body.error.field).toBe('rollNo');
    expect((await owner.patch(`/teach/students/${a!.id}`, { phone: b!.phone })).status).toBe(409);
    expect((await owner.patch(`/teach/students/${a!.id}`, { name: 'Asha', phone: '9500000001', notes: 'Shy at first.' })).status).toBe(200);
    expect((await w.person().signIn('9500000001')).status).toBe(200);
    await owner.post(`/teach/students/${a!.id}/pause`);
    expect((await a!.person.get('/practice')).body.error.code).toBe('no_access');
    expect((await a!.person.get('/interviews')).status).toBe(200);
    await owner.post(`/teach/students/${a!.id}/resume`);
    expect((await a!.person.get('/practice')).status).toBe(200);
    await owner.post(`/teach/students/${a!.id}/leave`);
    expect((await a!.person.get('/practice')).status).toBe(403);
    await owner.post(`/teach/students/${a!.id}/restore`);
    expect((await a!.person.get('/practice')).status).toBe(200);
    const d = (await owner.get(`/teach/students/${a!.id}`)).body;
    expect(d.student).toMatchObject({ name: 'Asha', notes: 'Shy at first.', batchId });
    expect(d.timeline.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['member.pause', 'member.resume', 'member.leave', 'member.restore', 'member.edited', 'device.registered']));
    expect(JSON.stringify(d.timeline)).not.toContain('Shy');
  });
});

describe('devices', () => {
  it('registers the first, holds the second, refuses forged and replayed proof, and moves on approval', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Device Academy' });
    const { person, id, phone } = students[0]!;
    const other = w.person();
    await other.signIn(phone);
    // Signed in, but this browser is not the registered one.
    expect((await other.get('/practice')).body.error.code).toBe('device_required');
    expect((await other.device()).body).toEqual({ status: 'pending' });
    // The page is told the reason, so it can explain it.
    expect((await other.get('/me')).body.me.block.code).toBe('device_required');
    expect((await other.get('/practice')).body.error.code).toBe('device_required');

    // A copied public key without its private key.
    const { challenge } = (await other.post('/devices/challenge')).body;
    const thief = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const { kty, crv, x, y } = person.key.publicKey.export({ format: 'jwk' });
    const publicKey = { kty, crv, x, y };
    const forged = sign('sha256', Buffer.from(challenge), { key: thief.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    expect((await other.post('/devices/connect', { challenge, signature: forged, publicKey })).status).toBe(403);
    // Even the right signature cannot reuse a spent challenge.
    const right = sign('sha256', Buffer.from(challenge), { key: person.key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    expect((await other.post('/devices/connect', { challenge, signature: right, publicKey })).status).toBe(403);

    const d = (await owner.get(`/teach/students/${id}`)).body.devices as Array<{ id: string; status: string }>;
    expect(d.map((v) => v.status).sort()).toEqual(['active', 'pending']);
    expect((await owner.get('/teach/overview')).body.attention[0].reason).toBe('device');
    await owner.post(`/teach/students/${id}/devices/${d.find((v) => v.status === 'pending')!.id}/approve`);
    expect((await person.get('/practice')).body.error.code).toBe('device_required');
    expect((await other.device()).body.status).toBe('active');
    expect((await other.get('/me')).body.me.block).toBeNull();
    expect((await other.get('/practice')).status).toBe(200);
  });

  it('knows the same phone again after its browser threw the key away, but never takes over one in use', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Safari Academy' });
    const { person, id, phone } = students[0]!;
    const newKey = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const listed = async () => ((await owner.get(`/teach/students/${id}`)).body.devices as Array<{ id: string; status: string }>).map((d) => [d.id, d.status]);
    const idle = (days: number) => w.db.run(sql`update devices set last_seen_at = now() - make_interval(days => ${days}) where status = 'active' and user_id = (select user_id from members where id = ${id})`);
    const before = await listed();

    // Yesterday it still had its key, so this looks like a copied cookie.
    await idle(1);
    const copied = w.person();
    copied.known = person.known;
    await copied.signIn(phone);
    expect((await copied.device()).body).toEqual({ status: 'pending' });
    // Asking again with yet another key does not fill the teacher's list.
    expect((await copied.device(newKey())).body).toEqual({ status: 'pending' });
    expect(await listed()).toHaveLength(2);
    await owner.post(`/teach/students/${id}/devices/${(await listed()).find((d) => d[1] === 'pending')![0]}/remove`);

    // After a week away the key is gone and the cookie is not.
    await idle(8);
    const stranger = w.person();
    await stranger.signIn(phone);
    expect((await stranger.device()).body).toEqual({ status: 'pending' });
    person.key = newKey();
    expect((await person.device()).body.status).toBe('active');
    expect((await person.get('/practice')).status).toBe(200);
    expect((await listed()).filter((d) => d[1] === 'active')).toEqual(before);
    expect((await owner.get(`/teach/students/${id}`)).body.timeline.map((e: { action: string }) => e.action)).toContain('device.renewed');
    // Just used, so it cannot be moved on with the cookie either.
    expect((await person.device(newKey())).body).toEqual({ status: 'pending' });
  });
});

describe('batches and staff', () => {
  it('answers with a new person’s number as it was saved, so that their link is not sent to another country', async () => {
    const owner = await boss.post('/admin/institutes', { name: 'Number Academy', seatLimit: 5, maxDevices: 1, dailySessions: 2, totalSessions: 10, ownerName: ' Leela  Rao ', ownerPhone: '98111 22334' });
    expect(owner.body.owner).toMatchObject({ name: 'Leela Rao', phone: '+919811122334', email: null, joinCode: expect.any(String) });
    const { owner: other } = await makeInstitute(w, boss, { name: 'Number School' });
    const teacher = await other.post('/teach/staff', { name: 'Omar', phone: '098111-22335', email: 'Omar@Number.Test', role: 'teacher', batchIds: null });
    expect(teacher.body).toMatchObject({ name: 'Omar', phone: '+919811122335', email: 'omar@number.test' });
  });

  it('limits a teacher to their batches', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'Staff Academy' });
    const other = (await owner.post('/teach/batches', { name: 'March', course: 'gme', startsOn: day(30) })).body.batch.id as string;
    const made = await owner.post('/teach/staff', { name: 'Teacher T', email: 'teacher@staff.test', role: 'teacher', batchIds: [other] });
    expect(made.status).toBe(201);
    const t = w.person();
    await t.post('/join', { code: made.body.joinCode, password: PASSWORD });
    expect((await t.get('/teach/students')).body.students).toEqual([]);
    expect((await t.get('/teach/batches')).body.batches.map((b: { name: string }) => b.name)).toEqual(['March']);
    for (const [m, p, b] of [
      ['GET', `/teach/students/${students[0]!.id}`], ['POST', `/teach/students/${students[0]!.id}/pause`], ['GET', `/teach/batches/${batchId}`],
      ['POST', `/teach/batches/${batchId}/link`, { action: 'open' }], ['POST', '/teach/students', { batchId, people: [{ name: 'X Y' }] }],
      ['POST', '/teach/assignments', { type: 'practice', dueOn: day(3), batchId }],
    ] as Array<[string, string, unknown?]>) expect([m, p, (await t.call(m, p, m === 'GET' ? undefined : b ?? {})).status]).toEqual([m, p, 404]);
    expect((await t.get('/teach/staff')).status).toBe(403);
    expect((await t.post('/teach/batches', { name: 'Mine', course: null, startsOn: day(0) })).status).toBe(403);
    expect((await t.get('/teach/log')).status).toBe(403);
    // Given the other batch as well, they see it at once.
    const staff = (await owner.get('/teach/staff')).body.staff as Array<{ id: string; role: string }>;
    await owner.patch(`/teach/staff/${staff.find((x) => x.role === 'teacher')!.id}`, { batchIds: null });
    expect((await t.get('/teach/students')).body.students).toHaveLength(1);
    expect((await owner.post(`/teach/staff/${staff.find((x) => x.role === 'owner')!.id}/leave`)).status).toBe(409);
  });

  it('pages through the log without losing entries that share one moment', async () => {
    const { owner, id: instituteId } = await makeInstitute(w, boss, { name: 'Log Academy' });
    // What a bulk change of 230 students leaves behind: one time on every row.
    await w.db.run(sql`insert into audit_log (institute_id, action, detail) select ${instituteId}, 'member.pause', jsonb_build_object('n', n) from generate_series(1, 230) n`);
    for (const [who, path] of [[owner, '/teach/log'], [boss, `/admin/log?institute=${instituteId}`]] as const) {
      const seen: string[] = [];
      let before: string | null = null;
      for (let page = 0; page < 5; page++) {
        const r: { status: number; body: { items: Array<{ id: string; action: string }>; next: string | null } } = await who.get(`${path}${before ? `${path.includes('?') ? '&' : '?'}before=${before}` : ''}`);
        expect(r.status).toBe(200);
        seen.push(...r.body.items.filter((x) => x.action === 'member.pause').map((x) => x.id));
        before = r.body.next;
        if (!before) break;
      }
      expect(before).toBeNull();
      expect(new Set(seen).size).toBe(230);
      expect(seen).toHaveLength(230);
    }
    expect((await owner.get('/teach/log?before=2026-01-01')).status).toBe(400);
  });

  it('keeps a batch with students from being deleted, and closes the course on its last day', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'Batch Academy' });
    expect((await owner.delete(`/teach/batches/${batchId}`)).status).toBe(409);
    expect((await owner.patch(`/teach/batches/${batchId}`, { endsOn: day(-20) })).status).toBe(400);
    await owner.patch(`/teach/batches/${batchId}`, { endsOn: day(-1) });
    const r = await students[0]!.person.get('/practice');
    expect(r.body.error.message).toBe('Your course has ended. You can still read your reports.');
    const map = (await owner.get(`/teach/batches/${batchId}`)).body;
    expect(map.weeks).toHaveLength(13);
    expect(map.topics.length).toBeGreaterThan(10);
  });
});

describe('institutes apart', () => {
  it('shows nothing of one institute to another, even when every id is known', async () => {
    const a = await makeInstitute(w, boss, { name: 'Alpha Academy' });
    const b = await makeInstitute(w, boss, { name: 'Beta Academy' });
    const sid = a.students[0]!.id;
    const assignment = (await a.owner.post('/teach/assignments', { type: 'practice', dueOn: day(3), batchId: a.batchId })).body.assignment.id;
    const note = (await a.owner.post('/teach/announcements', { title: 'Hello', body: '', batchId: null })).body.id;
    const staffId = (await a.owner.get('/teach/staff')).body.staff[0].id;
    const device = (await a.owner.get(`/teach/students/${sid}`)).body.devices[0].id;
    const tries: Array<[string, string, unknown?]> = [
      ['GET', `/teach/students/${sid}`], ['PATCH', `/teach/students/${sid}`, { name: 'Hacked' }], ['POST', `/teach/students/${sid}/pause`], ['POST', `/teach/students/${sid}/reset-password`],
      ['POST', `/teach/students/${sid}/devices/${device}/remove`], ['GET', `/teach/batches/${a.batchId}`], ['PATCH', `/teach/batches/${a.batchId}`, { name: 'Hacked' }],
      ['DELETE', `/teach/batches/${a.batchId}`], ['POST', `/teach/batches/${a.batchId}/link`, { action: 'open' }], ['PATCH', `/teach/staff/${staffId}`, { name: 'Hacked' }],
      ['POST', `/teach/staff/${staffId}/reset-password`], ['GET', `/teach/assignments/${assignment}`], ['DELETE', `/teach/assignments/${assignment}`], ['DELETE', `/teach/announcements/${note}`],
      ['POST', '/teach/assignments', { type: 'practice', dueOn: day(3), memberIds: [sid] }], ['POST', '/teach/announcements', { title: 'x', body: '', batchId: a.batchId }],
      ['POST', '/teach/students', { batchId: a.batchId, people: [{ name: 'Mole' }] }],
    ];
    for (const [m, p, body] of tries) {
      // Naming the other institute in the address changes nothing for a teacher.
      for (const q of ['', `?institute=${a.id}`]) {
        const r = await b.owner.call(m, p + q, m === 'GET' || m === 'DELETE' ? undefined : body ?? {});
        expect([m, p + q, r.status]).toEqual([m, p + q, 404]);
      }
    }
    const bulk = (await b.owner.post('/teach/students/bulk', { ids: [sid], action: 'pause' })).body;
    expect(bulk).toEqual({ done: [], failed: [] });
    expect((await b.owner.get(`/teach/overview?institute=${a.id}`)).body.institute.name).toBe('Beta Academy');
    expect((await boss.get(`/teach/overview?institute=${a.id}`)).body.institute.name).toBe('Alpha Academy');
    expect((await boss.get('/teach/overview')).status).toBe(400);
    // Students have no staff pages and no administrator pages at all.
    for (const p of ['/teach/overview', '/teach/students', '/admin/overview', '/admin/questions']) expect((await a.students[0]!.person.get(p)).status).toBe(404);
    expect((await a.owner.get('/admin/overview')).status).toBe(404);
    expect((await a.owner.get(`/teach/students/${sid}`)).body.student.name).toBe('Student 1');
  });

  it('stops a suspended institute at once', async () => {
    const a = await makeInstitute(w, boss, { name: 'Gamma Academy' });
    await boss.patch(`/admin/institutes/${a.id}`, { status: 'suspended' });
    expect((await a.students[0]!.person.get('/practice')).body.error.code).toBe('no_access');
    expect((await a.owner.get('/teach/overview')).body.error.code).toBe('no_access');
    await boss.patch(`/admin/institutes/${a.id}`, { status: 'active' });
    expect((await a.owner.get('/teach/overview')).status).toBe(200);
  });
});

describe('leaving', () => {
  it('exports and erases a student, keeping no trace of what they said', async () => {
    const { owner, students } = await makeInstitute(w, boss, { name: 'Leaving Academy' });
    const { person, phone } = students[0]!;
    const q = (await person.get('/practice')).body.question;
    await person.post('/practice', { attemptId: crypto.randomUUID(), questionId: q.id, answer: 'My private answer about buoyancy and density.' });
    const mine = await person.get('/me/export');
    expect(mine.text).toContain('My private answer');
    expect((await person.delete('/me', { password: 'wrong' })).status).toBe(400);
    expect((await person.delete('/me', { password: PASSWORD })).body).toEqual({ deleted: true });
    expect((await w.person().signIn(phone)).status).toBe(401);
    expect(await w.db.one(sql`select 1 as ok from answer_marks where answer like '%private answer%'`)).toBeNull();
    // Staff see that somebody has gone, not who, and nothing can be done with the entry any more.
    const { students: left, seats } = (await owner.get('/teach/students')).body;
    expect(seats.used).toBe(0);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ status: 'left', erased: true, name: 'Deleted account', phone: null, email: null, rollNo: '' });
    const at = `/teach/students/${left[0].id}`;
    for (const action of ['restore', 'invite', 'reset-password', 'resume']) {
      const r = await owner.post(`${at}/${action}`);
      expect([action, r.status, r.body.error.message]).toEqual([action, 409, 'Their account was deleted, so there is nothing to bring back. Add them again instead.']);
    }
    expect((await owner.patch(at, { name: 'Somebody Else' })).status).toBe(409);
    expect((await owner.post('/teach/students/bulk', { ids: [left[0].id], action: 'restore' })).body).toMatchObject({ done: [], failed: [{ id: left[0].id }] });
    expect((await owner.get(at)).body.timeline[0]).toMatchObject({ action: 'account.deleted', by: 'Former member' });
  });

  it('lets an owner erase someone who has left, but not an account that is also used elsewhere', async () => {
    const { owner, batchId, students } = await makeInstitute(w, boss, { name: 'Erasing Academy', students: 2 });
    const [one, two] = students as [(typeof students)[0], (typeof students)[0]];
    const q = (await one.person.get('/practice')).body.question;
    await one.person.post('/practice', { attemptId: crypto.randomUUID(), questionId: q.id, answer: 'Words a parent wants to be gone.' });
    const path = (id: string) => `/teach/students/${id}`;
    expect((await owner.delete(path(one.id))).body.error.message).toBe('Mark them as left first.');
    await owner.post(`${path(one.id)}/leave`);
    expect((await owner.delete(path(one.id))).body).toEqual({ deleted: true });
    expect(await w.db.one(sql`select 1 as ok from answer_marks where answer like '%parent wants%'`)).toBeNull();
    expect((await one.person.get('/me')).body.me).toBeNull();
    const gone = (await owner.get(path(one.id))).body;
    expect(gone.student).toMatchObject({ erased: true, name: 'Deleted account' });
    expect(gone.timeline[0].action).toBe('member.erased');
    expect((await owner.delete(path(one.id))).status).toBe(409);

    // Never joined: the entry itself goes.
    const { added } = (await owner.post('/teach/students', { batchId, people: [{ name: 'Never Came', phone: '9111100000' }] })).body;
    await owner.post(`${path(added[0].id)}/leave`);
    expect((await owner.delete(path(added[0].id))).status).toBe(200);
    expect((await owner.get(path(added[0].id))).status).toBe(404);

    // They have since joined another institute with the same account.
    const other = await makeInstitute(w, boss, { name: 'Second Academy', students: 0 });
    await owner.post(`${path(two.id)}/leave`);
    const invited = (await other.owner.post('/teach/students', { batchId: other.batchId, people: [{ name: 'Moved On' }] })).body.added[0];
    expect((await two.person.post('/join', { code: invited.code })).status).toBeLessThan(300);
    expect((await owner.delete(path(two.id))).body.error.message).toContain('only they can delete it');
    expect((await two.person.get('/me')).body.me.institute.name).toBe('Second Academy');
  });
});
