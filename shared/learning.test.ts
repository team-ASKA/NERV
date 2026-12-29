import { describe, expect, it } from 'vitest';
import {
  COURSE_WEEKS, NotEnoughQuestions, TOPICS, buildPlan, courseTopics, courseWeek, enoughAnswers, percentOf, planRounds,
  recommendKind, replayMastery, shortRounds, standing, topicById, topicId, type MarkEvent, type Mastery, type CourseKind,
} from './learning';
import { COMPANIES } from './companies';
import { starterQuestions } from './questionBank';
import { COURSES } from './syllabus';

const bank = starterQuestions();
const at = (day: number) => new Date(Date.UTC(2027, 0, 1 + day)).toISOString();
const ev = (mark: number | null, day: number, extra: Partial<MarkEvent> = {}): MarkEvent => ({ mark, source: 'interview', counts: true, at: at(day), ...extra });
const FIRE = topicId('core', 'fire on board');
const FLOAT = topicId('technical', 'buoyancy and floating');

describe('question bank and course', () => {
  it('has unique ids, real topics and marking points', () => {
    expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length);
    for (const q of bank) {
      expect(topicById(q.topicId), q.text).toBeTruthy();
      expect(q.key.length, q.text).toBeGreaterThan(10);
    }
  });
  it('marks each question on points of its own, not on its neighbour\'s', () => {
    const seen = new Map<string, string>();
    for (const q of bank) {
      expect(seen.get(q.key), q.text).toBeUndefined();
      seen.set(q.key, q.text);
    }
  });
  it('names only real topics in the weekly themes, and covers every topic once the course is done', () => {
    const themed = new Set(COURSE_WEEKS.flatMap((w) => w.topics));
    for (const id of themed) expect(topicById(id), id).toBeTruthy();
    expect(TOPICS.filter((t) => !themed.has(t.id)).map((t) => t.id)).toEqual([]);
  });
  it('counts weeks from the batch start', () => {
    const start = '2027-01-01';
    expect(courseWeek(start, Date.parse(at(-1)))).toBeNull();
    expect(courseWeek(start, Date.parse(at(6)))).toBe(1);
    expect(courseWeek(start, Date.parse(at(7)))).toBe(2);
    expect(courseWeek(start, Date.parse(at(400)))).toBe(13);
  });
  it('recommends four drills, two rounds and a mock each week, benchmark first', () => {
    const done: CourseKind[] = [];
    for (let i = 0; i < 7; i++) done.push(recommendKind(done, false));
    expect(done.filter((k) => k === 'drill')).toHaveLength(4);
    expect(done.filter((k) => k === 'round')).toHaveLength(2);
    expect(done[6]).toBe('mock');
    expect(recommendKind([], true)).toBe('mock');
  });
});

describe('replayMastery', () => {
  it('gives the same answer whatever order the marks arrive in', () => {
    const marks = [ev(1, 0), ev(3, 3), ev(4, 9)];
    expect(replayMastery(FLOAT, [marks[2]!, marks[0]!, marks[1]!])).toEqual(replayMastery(FLOAT, marks));
  });
  it('ignores unmarked answers and second tries', () => {
    expect(replayMastery(FLOAT, [ev(null, 0), ev(4, 1, { counts: false })]).attempts).toBe(0);
  });
  it('raises and lowers the level after two in a row', () => {
    expect(replayMastery(FLOAT, [ev(3, 0), ev(4, 1)]).level).toBe(2);
    expect(replayMastery(FLOAT, [ev(3, 0), ev(4, 1), ev(0, 2), ev(1, 3)]).level).toBe(1);
  });
  it('brings an unsafe answer back at once and spaces out good ones', () => {
    expect(replayMastery(FIRE, [ev(0, 0)]).dueAt).toBe(at(0));
    expect(replayMastery(FLOAT, [ev(1, 0)]).dueAt).toBe(at(2));
    expect(replayMastery(FLOAT, [ev(4, 0), ev(4, 1)]).dueAt).toBe(at(22));
  });
  it('withholds a verdict until there are three marks', () => {
    expect(standing(replayMastery(FLOAT, [ev(0, 0), ev(0, 1)]))).toBe('early');
    expect(standing(replayMastery(FLOAT, [ev(0, 0), ev(0, 1), ev(0, 2)]))).toBe('weak');
  });
});

describe('buildPlan', () => {
  const base = { bank, mastery: new Map<string, Mastery>(), lastAsked: new Map<string, string>(), now: Date.parse(at(20)) };

  it('plans every kind for every course and week, with no repeated question or wrong-department topic', () => {
    for (const course of COURSES) {
      const allowed = new Set(courseTopics(course.id).map((t) => t.id));
      for (const kind of ['drill', 'round', 'mock'] as const) {
        for (let week = 1; week <= 13; week++) {
          const plan = buildPlan({ ...base, kind, week, courseId: course.id, seed: week * 31 });
          const slots = planRounds(plan).flatMap((r) => plan.rounds[r]!.slots);
          expect(new Set(slots.map((s) => s.questionId)).size).toBe(slots.length);
          expect(slots.every((s) => allowed.has(s.topicId))).toBe(true);
          expect(planRounds(plan)).toHaveLength(kind === 'mock' ? 3 : 1);
        }
      }
    }
  });
  it('gives different interviews for different seeds, but identical benchmark topics', () => {
    const ids = (seed: number, week: number) =>
      planRounds(buildPlan({ ...base, kind: 'mock', week, courseId: 'dns', seed })).flatMap((r) =>
        buildPlan({ ...base, kind: 'mock', week, courseId: 'dns', seed }).rounds[r]!.slots.map((s) => s.topicId)).join();
    expect(ids(1, 3)).not.toBe(ids(2, 3));
    expect(ids(1, 1)).toBe(ids(2, 13));
  });
  it('avoids questions asked in the last two weeks when others exist', () => {
    const first = buildPlan({ ...base, kind: 'mock', week: 3, courseId: 'dns', seed: 5 });
    const asked = new Map(planRounds(first).flatMap((r) => first.rounds[r]!.slots.map((s) => [s.questionId, at(19)] as const)));
    const second = buildPlan({ ...base, lastAsked: asked, kind: 'mock', week: 3, courseId: 'dns', seed: 5 });
    const repeats = planRounds(second).flatMap((r) => second.rounds[r]!.slots).filter((s) => asked.has(s.questionId));
    expect(repeats).toEqual([]);
  });
  it('leaves a round alone while its questions are used up, and still has something to ask when all of them are', () => {
    const yesterday = (of: typeof bank) => new Map(of.map((q) => [q.id, at(19)]));
    // Week 4 is about ranks and ships: the second round.
    const round = (lastAsked: Map<string, string>, seed: number) => planRounds(buildPlan({ ...base, lastAsked, kind: 'drill', week: 4, courseId: 'dns', seed }))[0];
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    expect(seeds.some((s) => round(new Map(), s) === 'core')).toBe(true);
    expect(seeds.some((s) => round(yesterday(bank.filter((q) => q.round === 'core')), s) === 'core')).toBe(false);
    const again = buildPlan({ ...base, lastAsked: yesterday(bank), kind: 'mock', week: 4, courseId: 'dns', seed: 3 });
    expect(planRounds(again).map((r) => again.rounds[r]!.slots.length)).toEqual([5, 4, 4]);
  });
  it('keeps two weeks between the same question all through the course, except on weak topics and in benchmarks', () => {
    const lastAsked = new Map<string, string>();
    const marks = new Map<string, MarkEvent[]>();
    const count = { asked: 0, early: 0 };
    let done: CourseKind[] = [];
    for (let day = 0; day < 91; day++) {
      if (day % 7 === 0) done = [];
      const week = Math.floor(day / 7) + 1;
      const now = Date.parse('2027-01-18T10:00:00Z') + day * 86_400_000;
      const kind = recommendKind(done, COURSE_WEEKS[week - 1]!.benchmark, week);
      done.push(kind);
      const mastery = new Map([...marks].map(([id, events]) => [id, replayMastery(id, events)]));
      const plan = buildPlan({ kind, courseId: 'dns', week, bank, mastery, lastAsked, seed: day + 1, now, company: COMPANIES[day % COMPANIES.length] });
      for (const s of planRounds(plan).flatMap((r) => plan.rounds[r]!.slots)) {
        const before = lastAsked.get(s.questionId);
        const m = mastery.get(s.topicId);
        if (!plan.benchmark && !(m && m.score < 0.5)) {
          count.asked += 1;
          if (before && now - Date.parse(before) < 14 * 86_400_000) count.early += 1;
        }
        lastAsked.set(s.questionId, new Date(now).toISOString());
        // Every fifth answer is a poor one.
        marks.set(s.topicId, [...(marks.get(s.topicId) ?? []), { mark: count.asked % 5 ? 3 : 1, source: 'interview', counts: true, at: new Date(now).toISOString() }]);
      }
    }
    expect(count.asked).toBeGreaterThan(400);
    expect(count.early / count.asked).toBeLessThan(0.02);
  });
  it('puts a failed safety topic into the next mock', () => {
    const mastery = new Map([[FIRE, replayMastery(FIRE, [ev(0, 19)])]]);
    const plan = buildPlan({ ...base, mastery, kind: 'mock', week: 3, courseId: 'dns', seed: 9 });
    expect(plan.rounds.core!.slots.some((s) => s.topicId === FIRE)).toBe(true);
    expect(plan.brief).toContain('fire on board');
  });
  it('refuses when the approved bank is too small', () => {
    expect(() => buildPlan({ ...base, bank: bank.slice(0, 2), kind: 'mock', week: 3, courseId: 'dns', seed: 1 })).toThrow(NotEnoughQuestions);
  });
});

it('scores only what was marked', () => {
  expect(percentOf([])).toBeNull();
  expect([5, 8, 13].map(enoughAnswers)).toEqual([3, 4, 7]);
  expect(percentOf([{ mark: null }, { mark: 3 }, { mark: 1 }])).toBe(50);
});

describe('questions that are ready', () => {
  const q = (id: string, topicId: string, round: 'technical' | 'core' | 'hr') => ({ id, topicId, round, level: 1, text: id, key: '' });
  const topic = (round: 'technical' | 'core' | 'hr', course = 'dns') => courseTopics(course).find((t) => t.round === round)!.id;

  it('names every round that is short, and the plan agrees', () => {
    const one = topic('technical');
    const bank = [1, 2, 3].map((n) => q(`t${n}`, one, 'technical'));
    expect(shortRounds([], 'dns')).toEqual(['technical', 'core', 'hr']);
    expect(shortRounds(bank, 'dns')).toEqual(['core', 'hr']);
    const full = [...bank, ...(['core', 'hr'] as const).flatMap((r) => [1, 2, 3].map((n) => q(`${r}${n}`, topic(r), r)))];
    expect(shortRounds(full, 'dns')).toEqual([]);
    const make = (b: typeof full) => buildPlan({ kind: 'mock', week: null, courseId: 'dns', bank: b, mastery: new Map(), lastAsked: new Map(), seed: 1 });
    expect(() => make(bank)).toThrow(NotEnoughQuestions);
    expect(Object.keys(make(full).rounds)).toHaveLength(3);
  });
});
