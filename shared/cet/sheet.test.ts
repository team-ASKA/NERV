import { describe, expect, it } from 'vitest';
import { CET_TOPICS } from './topics';
import { readQuestions } from './sheet';
import { clockOf, sizeWords } from './what';

const t = CET_TOPICS[0]!;
const HEAD = 'Topic,Question,A,B,C,D,Answer,Solution,Level';

describe('questions from a spreadsheet', () => {
  it('are read by the names of the columns, in any order', () => {
    const s = readQuestions(`Question\tOption A\tOption B\tOption C\tOption D\tCorrect answer\tTopic\n"2 + 2, is"\t3\t4\t5\t6\tb\t${t.name.toUpperCase()}\n`);
    expect(s).toEqual({ rows: [{ topicId: t.id, level: 2, text: '2 + 2, is', options: ['3', '4', '5', '6'], answer: 1, solution: '' }], bad: [], at: [2], problem: null });
  });
  it('take the answer as a letter, as a place, or written out, and prefer what is written out', () => {
    const row = (key: string, options = 'cat,dog,ox,hen') => readQuestions(`${HEAD}\n${t.id},Which one is it,${options},${key},,3`).rows[0]?.answer;
    expect([row('D'), row('(c)'), row('2'), row('Ox'), row('2', '4,3,2,1')]).toEqual([3, 2, 1, 2, 2]);
  });
  it('say which row is wrong and why, and keep the rest', () => {
    const s = readQuestions([HEAD, `${t.id},One,a1,b1,c1,d1,A,,`, `Knitting,Two,a1,b1,c1,d1,A,,`, `${t.id},Three,a1,b1,,d1,A,,`, `${t.id},Four,a1,b1,c1,d1,E,,`, ',Five,a1,b1,c1,d1,A,,'].join('\n'));
    expect(s.rows).toHaveLength(1);
    expect(s.bad.map((b) => b.row)).toEqual([3, 4, 5, 6]);
    expect(readQuestions([HEAD, ',Five,a1,b1,c1,d1,A,,'].join('\n'), t.id).rows[0]?.topicId).toBe(t.id);
  });
  it('need a heading row', () => {
    expect(readQuestions('What is 2 + 2,3,4,5,6,B').problem).toMatch(/Missing: Question/);
    expect(readQuestions('')).toMatchObject({ rows: [], problem: null });
  });
});

describe('what a test is', () => {
  it('knows the clock', () => {
    expect(clockOf('imu-cet')).toMatchObject({ questions: 200, minutes: 180, wrong: 0.25 });
    expect(clockOf('subject:physics')).toMatchObject({ name: 'the Physics test', questions: 25 });
    expect(clockOf('topic:physics.motion')).toBeNull();
    expect(sizeWords('msc')).toBe('Written test, 50 questions in 90 minutes');
  });
});
