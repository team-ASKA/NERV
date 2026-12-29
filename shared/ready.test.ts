import { describe, expect, it } from 'vitest';
import { readiness, type ReadyInput } from './ready';

const of = (x: Partial<ReadyInput> = {}) => {
  const recent = x.recent ?? [60, 62, 64, 66, 68, 70, 72, 74, 76, 78];
  return readiness({ recent, scored: recent.length, full: [70, 74], unsafe: 0, weakSafety: 0, ...x });
};

describe('who is ready', () => {
  it('is somebody with enough practice, good full interviews and nothing unsafe open', () => {
    expect(of()).toEqual({ state: 'ready', missing: [], change: 10 });
  });
  it('is nobody with an unsafe answer open, however good the marks', () => {
    expect(of({ unsafe: 1 })).toMatchObject({ state: 'on_the_way', missing: ['unsafe'] });
    expect(of({ weakSafety: 2 }).missing).toEqual(['safety_topics']);
  });
  it('says nothing after two interviews', () => {
    expect(of({ recent: [90, 95], full: [] }).state).toBe('early');
    expect(of({ recent: [], full: [] }).state).toBe('early');
  });
  it('names what is missing', () => {
    expect(of({ recent: [70, 70, 70, 70], full: [70] })).toEqual({ state: 'on_the_way', missing: ['full', 'more'], change: null });
    expect(of({ full: [80, 40] }).missing).toEqual(['full_low']);
  });
  it('is stuck when marks are low, or do not move while there is far to go', () => {
    expect(of({ recent: [40, 42, 38, 41, 44, 40] }).state).toBe('stuck');
    expect(of({ recent: [55, 56, 54, 55, 55, 55, 56, 54, 55, 56] }).state).toBe('stuck');
    expect(of({ recent: [45, 46, 47, 48, 49, 55, 56, 57, 58, 59] }).state).toBe('on_the_way');
    // What the page calls 65% counts as 65%.
    expect(of({ recent: [65, 65, 65, 65, 65, 64, 65, 65, 65, 64] }).state).toBe('ready');
    // Standing still at a good level is not being stuck.
    expect(of({ recent: Array(10).fill(75) }).state).toBe('ready');
    expect(of({ recent: [40, 40, 40, 40, 40] }).state).toBe('on_the_way');
  });
});
