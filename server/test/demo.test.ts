/**
 * What DEMO.md promises to show is in the sample, whatever time of the day it
 * is made. Nobody wants to find out in front of an institute that it is not.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../demo/index.js';
import { DAY, indiaDate } from '../lib/time.js';
import type { AssignmentLine, LearnHome, ReportView, StudentDetail, TeachCet, TeachOverview, TeachReport } from '../../shared/views.js';
import { makeWorld, type Person, type World } from './harness.js';

let w: World;
beforeAll(async () => {
  w = await makeWorld();
});
afterAll(() => w.close());

const password = 'sample voyage 2026';
/** That hour in India, on the last day that is over. */
const yesterday = (hour: number) => Date.parse(`${indiaDate(Date.now() - DAY)}T00:00:00+05:30`) + hour * 3_600_000;

describe('the sample institute', () => {
  it.each([1, 15])('has everything the demo needs when it is made at %i:00', async (hour) => {
    expect(await seedDemo(w.db, w.s.cfg, w.s.log, { password, now: yesterday(hour) })).toContain('Made "Sample Maritime Academy"');
    const signedIn = async (who: string): Promise<Person> => {
      const p = w.person();
      expect((await p.signIn(`${who}@example.com`, password)).status).toBe(200);
      return p;
    };

    const teacher = await signedIn('teacher');
    const { attention } = (await teacher.get('/teach/overview')).body as TeachOverview;
    const why = (name: string) => attention.filter((a) => a.name.startsWith(name)).map((a) => a.reason);
    expect(why('Gurpreet')).toContain('unsafe');
    expect(why('Ritika')).toContain('unsafe');
    expect(why('Joseph')).toContain('quiet');
    expect(why('Vikram')).toContain('device');
    expect(why('Nikhil')).toContain('approve');
    expect(why('Sai')).toContain('fair_play');

    // The latest one in the list: left twice, and somebody else in the picture.
    const sai = attention.find((a) => a.name === 'Sai Kiran')!;
    const [latest] = (await teacher.get(`/teach/students/${sai.id}`)).body.interviews as StudentDetail['interviews'];
    expect(latest).toMatchObject({ kind: 'mock', fairPlay: 'look' });
    const { fairPlay } = (await teacher.get(`/teach/reports/${latest!.id}`)).body.report;
    expect(fairPlay.look.sort()).toEqual(['company', 'left']);
    expect(fairPlay.notices.map((n: { kind: string }) => n.kind)).toEqual(['left', 'left', 'company']);

    // Every page a teacher opens has something to say.
    const { readiness } = (await teacher.get('/teach/overview')).body as TeachOverview;
    const states = readiness.map((x) => x.ready.state);
    for (const s of ['ready', 'on_the_way', 'stuck']) expect(states, s).toContain(s);
    const cet = (await teacher.get('/teach/cet')).body as TeachCet;
    expect(cet.missed.length).toBeGreaterThan(3);
    expect(cet.students.filter((x) => x.papers.length > 0).length).toBeGreaterThan(12);
    expect((await teacher.get('/teach/field-reports')).body.reports.length).toBeGreaterThan(3);
    const work = (await teacher.get('/teach/assignments')).body.assignments as AssignmentLine[];
    expect(work.find((x) => x.type === 'test')!.done).toBeGreaterThan(2);

    for (const name of ['arjun', 'sneha']) {
      const student = await signedIn(name);
      // How they came across is in the latest report, and it fits what was said.
      const [mine] = (await student.get('/interviews')).body.items as Array<{ id: string }>;
      const { report } = (await student.get(`/reports/${mine!.id}`)).body as { report: ReportView };
      expect(report.answers.every((a) => a.steps.length > 0)).toBe(true);
      expect(Object.keys(report.across!.times).length).toBeGreaterThan(1);
      const { transcript } = (await teacher.get(`/teach/reports/${mine!.id}`)).body as TeachReport;
      expect(transcript.filter((x) => x.role === 'candidate').map((x) => x.text).join('\n')).toBe(report.answers.map((a) => a.answer).join('\n'));
      // The weakest answers a second time, side by side with the first. The best student has none to go back to.
      expect(report.kind).toBe('panel');
      expect(report.retakes).toHaveLength(name === 'arjun' ? 1 : 0);
      for (const x of report.retakes) {
        const second = ((await student.get(`/reports/${x.id}`)).body as { report: ReportView }).report;
        expect(second.answers.length).toBeGreaterThan(0);
        expect(second.answers.every((a) => a.before && a.mark! >= a.before.mark!)).toBe(true);
      }
      expect(report.answers.filter((a) => a.quote && a.answer.includes(a.quote)).length).toBeGreaterThan(report.answers.length / 3);
      // Company rooms belong to the course from the fifth week.
      expect((await student.get('/interviews')).body.items.some((i: { kind: string }) => i.kind === 'panel')).toBe(true);
      // Nobody's device yet, so the first browser becomes it.
      expect((await student.device()).body).toMatchObject({ status: 'active' });
      const home = (await student.get('/learn')).body as LearnHome;
      expect(home.week).toMatchObject({ number: 9, of: 13 });
      // Oldest first, whatever kind they were: averages and readiness count on it.
      const dates = home.history.map((h) => Date.parse(h.date));
      expect(dates).toEqual([...dates].sort((x, y) => x - y));
      expect(home.allowance).toMatchObject({ today: 0, perDay: 2 });
    }
    // Two months of twenty students are written one by one.
  }, 120_000);
});
