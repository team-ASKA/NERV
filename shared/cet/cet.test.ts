import { describe, expect, it } from 'vitest';
import { cetStarters } from './bank.js';
import { canFill, drawPaper, drawPractice, mark, readWhat, topicStanding, type Met } from './engine.js';
import { FAMILIES } from './made.js';
import { PAPERS, SUBJECTS, SUBJECT_TEST, paperById, sizeOf } from './papers.js';
import { CET_TOPICS, CET_WEEKS, cetTopic } from './topics.js';

const bank = cetStarters();
const none = new Map<string, Met>();

describe('the questions of the written test', () => {
  it('each have four different answers, a topic, a solution and an id of their own', () => {
    expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length);
    for (const q of bank) {
      expect(cetTopic(q.topicId)?.subject, q.id).toBe(q.subject);
      expect(q.options.length, q.id).toBe(4);
      expect(new Set(q.options.map((o) => o.trim().toLowerCase())).size, `${q.id} ${q.options}`).toBe(4);
      expect(q.options.join(), q.id).not.toMatch(/NaN|undefined|Infinity/);
      expect(q.solution.length, q.id).toBeGreaterThan(3);
      expect(`${q.text}${q.options}${q.solution}`, q.id).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('do not appear twice', () => {
    const seen = new Map<string, string>();
    for (const q of bank) {
      const key = `${q.text}|${q.options[0]}`;
      expect(seen.get(key), key).toBeUndefined();
      seen.set(key, q.id);
    }
  });

  it('cover every topic, and every week names real ones', () => {
    for (const t of CET_TOPICS) expect(bank.filter((q) => q.topicId === t.id).length, t.id).toBeGreaterThanOrEqual(5);
    const taught = CET_WEEKS.flatMap((w) => w.topics);
    for (const id of taught) expect(cetTopic(id), id).toBeTruthy();
    expect(new Set(taught).size).toBe(CET_TOPICS.length);
    for (const w of CET_WEEKS) expect(w.test.kind === 'paper' ? paperById(w.test.id) : SUBJECTS.includes(w.test.id as never), w.title).toBeTruthy();
  });

  it('with figures come from families that each stay in one topic', () => {
    for (const f of FAMILIES) expect(cetTopic(f.topic), f.name).toBeTruthy();
    expect(new Set(FAMILIES.map((f) => `${f.topic}.${f.name}`)).size).toBe(FAMILIES.length);
  });
});

describe('a paper', () => {
  it.each(PAPERS.map((p) => [p.id, p] as const))('%s can be filled with no two questions alike', (_id, p) => {
    expect(canFill(bank, p.counts)).toBe(true);
    const ids = drawPaper(bank, p.counts, none)!;
    expect(ids.length).toBe(sizeOf(p));
    const own = ids.map((id) => bank.find((q) => q.id === id)!);
    expect(new Set(own.map((q) => q.family)).size).toBe(ids.length);
    // One subject after the other.
    const order = own.map((q) => q.subject);
    expect(new Set(order.filter((s, i) => s !== order[i - 1])).size).toBe(order.filter((s, i) => s !== order[i - 1]).length);
  });

  it('spreads a subject over its topics', () => {
    const ids = drawPaper(bank, { physics: SUBJECT_TEST.questions }, none)!;
    expect(new Set(ids.map((id) => bank.find((q) => q.id === id)!.topicId)).size).toBe(15);
  });

  it('brings questions the student has not met first', () => {
    const met = new Map<string, Met>();
    const first = drawPaper(bank, { english: 25 }, met)!;
    for (const id of first) met.set(id, { times: 1, last: true });
    const second = drawPaper(bank, { english: 25 }, met)!;
    expect(second.filter((id) => first.includes(id)).length).toBeLessThanOrEqual(3);
  });

  it('is refused when the bank is too small', () => {
    expect(drawPaper(bank.slice(0, 5), { physics: 50 }, none)).toBeNull();
    expect(canFill(bank.slice(0, 5), { physics: 50 })).toBe(false);
  });

  it('for practice takes different kinds before other figures of one', () => {
    const pool = bank.filter((q) => q.topicId === 'physics.motion');
    const ids = drawPractice(pool, 8, none);
    expect(new Set(ids).size).toBe(8);
    expect(new Set(ids.map((id) => pool.find((q) => q.id === id)!.family)).size).toBe(8);
    expect(drawPractice(pool, 500, none).length).toBe(pool.length);
  });
});

describe('marking', () => {
  const q = (subject: 'physics' | 'maths', topicId: string) => ({ subject, topicId, right: 1 });
  const items = [q('physics', 'physics.motion'), q('physics', 'physics.motion'), q('maths', 'maths.sets'), q('maths', 'maths.sets')];
  it('takes a quarter off for a wrong answer and nothing for a blank one', () => {
    const r = mark(items, [1, 0, 2, null], 0.25);
    expect(r).toMatchObject({ total: 4, right: 1, wrong: 2, blank: 1, marks: 0.5, lost: 0.5, percent: 13 });
    expect(r.subjects).toEqual([{ subject: 'physics', total: 2, right: 1, wrong: 1, blank: 0, marks: 0.75 }, { subject: 'maths', total: 2, right: 0, wrong: 1, blank: 1, marks: -0.25 }]);
    expect(r.topics).toHaveLength(2);
  });
  it('never gives a percentage below zero', () => expect(mark(items, [0, 0, 0, 0], 0.5)).toMatchObject({ marks: -2, percent: 0 }));
  it('treats missing answers as blank', () => expect(mark(items, [], 0.25)).toMatchObject({ blank: 4, marks: 0 }));
  it('says where a topic stands only after a few answers', () => {
    expect([topicStanding(0, 0), topicStanding(2, 1), topicStanding(1, 4), topicStanding(3, 2), topicStanding(9, 1)]).toEqual(['unseen', 'early', 'weak', 'building', 'strong']);
  });
  it('reads what is to be started', () => {
    expect(readWhat('imu-cet')).toEqual({ kind: 'paper', id: 'imu-cet' });
    expect(readWhat('subject:physics')).toEqual({ kind: 'subject', id: 'physics' });
    expect(readWhat('topic:maths.sets')).toEqual({ kind: 'topic', id: 'maths.sets' });
    expect(readWhat('mistakes')).toEqual({ kind: 'mistakes' });
    expect(readWhat('subject:magic')).toBeNull();
  });
});
