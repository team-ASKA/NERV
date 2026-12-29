import { describe, expect, it } from 'vitest';
import { FRAME_MS, SpeechGate, STOP_MS } from './gate';

const run = (g: SpeechGate, frames: number, likely: number, loud = 0.1, strict = false) => Array.from({ length: frames }, () => g.step(likely, loud, strict)).filter(Boolean);

describe('when the student is speaking', () => {
  it('starts after two frames of speech and stops after a short silence', () => {
    const g = new SpeechGate();
    expect(run(g, 1, 0.9)).toEqual([]);
    expect(run(g, 1, 0.9)).toEqual(['start']);
    expect(run(g, 50, 0.9)).toEqual([]);
    expect(run(g, Math.floor(STOP_MS / FRAME_MS), 0.1)).toEqual([]);
    expect(run(g, 1, 0.1)).toEqual(['stop']);
    expect(g.silence).toBeGreaterThanOrEqual(STOP_MS);
    expect(g.silence).toBeLessThan(STOP_MS + FRAME_MS);
  });

  it('does not take a click for a word, or a short dip for the end', () => {
    const g = new SpeechGate();
    for (let i = 0; i < 20; i++) expect(run(g, 1, i % 2 ? 0.1 : 0.9)).toEqual([]);
    run(g, 10, 0.9);
    for (let i = 0; i < 20; i++) expect(run(g, 1, i % 6 ? 0.1 : 0.9)).toEqual([]);
  });

  it('is harder to set off while the interviewer talks', () => {
    const g = new SpeechGate();
    expect(run(g, 30, 0.6, 0.1, true)).toEqual([]);
    expect(run(g, 3, 0.9, 0.1, true)).toEqual([]);
    expect(run(g, 1, 0.9, 0.1, true)).toEqual(['start']);
  });

  it('ends the answer while someone further away is still talking', () => {
    const g = new SpeechGate();
    run(g, 60, 0.95, 0.12);
    expect(run(g, 8, 0.95, 0.004)).toEqual(['stop']);
    expect(run(g, 20, 0.95, 0.004)).toEqual([]);
    // The student again.
    expect(run(g, 2, 0.95, 0.1)).toEqual(['start']);
  });

  it('gives in when the quieter voice goes on: it is the student, further from the microphone', () => {
    const g = new SpeechGate();
    run(g, 60, 0.95, 0.12);
    run(g, 20, 0.05, 0.001);
    expect(run(g, 60, 0.95, 0.005)).toEqual(['start']);
  });
});
