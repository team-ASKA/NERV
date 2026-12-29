import { describe, expect, it } from 'vitest';
import { together, totals, watchLevel, worthALook, type Notice, type NoticeKind } from './watch.js';

const n = (kind: NoticeKind, seconds: number, question: number | null = 1, round: Notice['round'] = 'technical'): Notice => ({ kind, seconds, question, round, at: 0 });

describe('what is watched', () => {
  it('follows the institute and the kind of interview', () => {
    expect(watchLevel('off', 'mock')).toBeNull();
    expect(watchLevel('page', 'mock')).toBe('page');
    expect([watchLevel('mocks', 'drill'), watchLevel('mocks', 'round'), watchLevel('mocks', 'mock')]).toEqual(['page', 'page', 'camera']);
    expect(watchLevel('all', 'drill')).toBe('camera');
  });
});

describe('adding up', () => {
  it('counts each kind once, with its time and its places', () => {
    const t = totals([n('aside', 8, 3), n('left', 4, 2), n('left', 7, 2), n('left', 3, 1, 'core')]);
    expect(t.map((x) => x.kind)).toEqual(['left', 'aside']);
    expect(t[0]).toEqual({ kind: 'left', times: 3, seconds: 14, places: [{ round: 'technical', question: 2 }, { round: 'core', question: 1 }] });
  });

  it('does not count a page that was gone for a blink', () => {
    expect(totals([n('left', 0)])).toEqual([]);
    // Pasting takes no time, and counts.
    expect(totals([n('pasted', 0)])).toHaveLength(1);
  });
});

describe('what is worth a look', () => {
  it('leaves an ordinary interview alone', () => {
    expect(worthALook([])).toEqual([]);
    // A message came in, somebody walked past, they looked at the ceiling to think, and leaned out of the picture.
    expect(worthALook([n('left', 4), n('company', 3), n('aside', 7), n('aside', 9), n('absent', 6), n('window', 5)])).toEqual([]);
  });

  it('points at a habit, a second person and text from elsewhere', () => {
    expect(worthALook([n('left', 4, 1), n('left', 5, 3)])).toEqual(['left']);
    expect(worthALook([n('left', 25)])).toEqual(['left']);
    expect(worthALook([n('company', 40)])).toEqual(['company']);
    expect(worthALook([n('pasted', 0)])).toEqual(['pasted']);
    expect(worthALook([n('aside', 20), n('aside', 30), n('blind', 90)])).toEqual(['aside', 'blind']);
  });
});

it('puts the rounds of an interview together', () => {
  const off = { camera: 'off', watched: 0, seen: 0, faced: 0 } as const;
  const on = { camera: 'on', watched: 100, seen: 90, faced: 80 } as const;
  expect(together([off, on, on])).toEqual({ camera: 'on', watched: 200, seen: 180, faced: 160 });
  expect(together([off, { ...off, camera: 'failed' }]).camera).toBe('failed');
  expect(together([]).camera).toBe('off');
});
