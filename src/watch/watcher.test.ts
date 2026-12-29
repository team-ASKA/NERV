import { beforeEach, describe, expect, it } from 'vitest';
import type { Face } from './yunet';
import { AFTER, Watcher, turned, type Look, type WatchNotice } from './watcher';

/** What the network said about a rendered head that was turned by a known angle: the points, and those of the same picture tilted by 15 degrees. */
const HEAD: Array<[turnedBy: number, straight: number[], tilted: number[]]> = [
  [0, [113.1, 108.5, 143.4, 108.9, 128.9, 127.8, 114.4, 139.6, 140.2, 139.7], [118.2, 108.8, 145.8, 107.1, 136.3, 125.8, 125.5, 137.8, 150.3, 136.6]],
  [15, [126.9, 109.7, 156, 110.3, 145.6, 126.9, 128, 138.3, 152.2, 138.1], [130.9, 107, 160.6, 105.9, 152, 122.7, 136.6, 135.9, 160.4, 133.7]],
  [30, [142.9, 107.2, 166.4, 107.8, 163, 124.3, 143.6, 136.5, 163.4, 137.4], [147, 101.2, 167.8, 99.3, 168.6, 116.1, 152.5, 130, 171.9, 129]],
  [-45, [79, 106, 102.3, 106, 79.9, 122.1, 81.4, 135.1, 101.3, 135.5], [88.6, 114.8, 104.7, 114.6, 87.3, 132.1, 93, 143.6, 105.5, 143.7]],
  [60, [166.8, 108.5, 177.5, 107.9, 183.3, 123, 166.6, 134.5, 173.5, 136.5], [172.9, 95.3, 182.1, 94.3, 190, 108.3, 174, 123, 180.4, 123.6]],
];
/** The same head looking down: 0, 20, 30 and 40 degrees. */
const DOWN = [
  [113.1, 108.5, 143.4, 108.9, 128.9, 127.8, 114.4, 139.6, 140.2, 139.7],
  [111.5, 129.7, 142.1, 129.3, 128.1, 149.1, 116.2, 159.3, 141.7, 159.2],
  [110.7, 142.4, 138, 141, 126.5, 162.5, 118.8, 169.4, 140.1, 170],
  [107.2, 155.3, 133.4, 153.4, 120.4, 173.9, 116, 173.9, 134.6, 176.9],
];
const ofPoints = (points: number[]): Face => ({ score: 0.9, x: 100, y: 90, w: 60, h: 75, points });

/** A face at a place, turned by some degrees. */
function face(o: { x?: number; w?: number; side?: number; down?: number; score?: number } = {}): Face {
  const { x = 128, w = 60, side = 0, down = 0.6, score = 0.9 } = o;
  const eyes = w * 0.5;
  const across = (Math.tan((side * Math.PI) / 180) / 1.65) * eyes;
  const long = w * 0.55;
  return { score, x: x - w / 2, y: 60, w, h: w * 1.25, points: [x - eyes / 2, 80, x + eyes / 2, 80, x + across, 80 + down * long, x - eyes / 2.4, 80 + long, x + eyes / 2.4, 80 + long] };
}

describe('where a face is turned', () => {
  it('reads the angle of a real picture to a few degrees, tilted or not', () => {
    for (const [angle, straight, tilted] of HEAD) {
      expect(Math.abs(turned(ofPoints(straight)).side - angle), `${angle}`).toBeLessThan(9);
      expect(Math.abs(turned(ofPoints(tilted)).side - angle), `${angle} tilted`).toBeLessThan(12);
    }
  });
  it('sees a head go down', () => {
    const down = DOWN.map((p) => turned(ofPoints(p)).down);
    expect([...down].sort((a, b) => a - b)).toEqual(down);
    // Nodding is not looking away, reading from one's knees is.
    expect(down[1]! - down[0]!).toBeLessThan(0.1);
    expect(down[2]! - down[0]!).toBeGreaterThan(0.1);
  });
});

describe('the watcher', () => {
  let w: Watcher;
  let said: WatchNotice[];
  let now: number;
  const look = (faces: Face[], o: Partial<Look> = {}) => w.look({ at: now, faces, dark: false, same: false, ...o });
  /** The same thing in front of the camera for some seconds, looked at twice a second. */
  const wait = (seconds: number, see: () => Face[] = () => [face()], o: Partial<Look> = {}) => {
    for (const until = now + seconds * 1_000; now < until; ) {
      now += 500;
      w.tick(now);
      look(see(), o);
    }
  };
  const kinds = () => said.filter((n) => n.lasted === null).map((n) => n.kind);
  const last = () => said[said.length - 1]!;
  beforeEach(() => {
    now = 100_000;
    said = [];
    w = new Watcher(true);
    w.power(true);
    wait(6);
    w.begin(now, (n) => said.push(n));
  });

  it('says nothing about an honest round', () => {
    for (let i = 0; i < 40; i++) {
      wait(4);
      wait(1.5, () => [face({ side: 50 })]);
      wait(4, () => [face({ x: 120 + (i % 5) * 4, side: (i % 7) * 3 - 9, down: 0.58 + (i % 3) * 0.03 })]);
      wait(2, () => []);
    }
    expect(said).toEqual([]);
    const { watched, seen, faced } = w.spent();
    expect(watched).toBe(460_000);
    expect(seen / watched).toBeGreaterThan(0.8);
    expect(faced / seen).toBeGreaterThan(0.8);
    expect(w.spent().watched).toBe(0);
  });

  it('notices a face that is gone, and for how long', () => {
    wait(3);
    const from = now + 500;
    wait(10, () => []);
    expect(kinds()).toEqual(['absent']);
    expect(w.view).toEqual({ sees: 'nobody', now: 'absent' });
    // Back for a moment is not back.
    wait(0.5);
    wait(5, () => []);
    wait(3);
    expect(said).toHaveLength(2);
    expect(last()).toMatchObject({ id: said[0]!.id, kind: 'absent', from, lasted: 15_000 });
    expect(w.view).toEqual({ sees: 'you', now: null });
  });

  it('notices a second person, but not one far away or on a poster', () => {
    let x = 40;
    wait(10, () => [face(), face({ x: 40, w: 15 })]);
    wait(10, () => [face(), face({ x: 40, w: 30 })]);
    expect(said).toEqual([]);
    expect(w.view.sees).toBe('several');
    wait(5);
    wait(4, () => [face(), face({ x: (x += 2), w: 30 })]);
    expect(kinds()).toEqual(['company']);
    expect(w.view.now).toBe('company');
    wait(3);
    expect(last().lasted).toBe(3_500);
  });

  it('notices somebody who keeps looking somewhere else, sideways or down', () => {
    wait(9, () => [face({ side: -45 })]);
    wait(4);
    wait(9, () => [face({ down: 0.75 })]);
    wait(4);
    expect(kinds()).toEqual(['aside', 'aside']);
    // While they type, they look at the keys.
    w.typing = true;
    wait(20, () => [face({ down: 0.8 })]);
    expect(said).toHaveLength(4);
  });

  it('learns how they sit instead of assuming it', () => {
    // The phone stands to the side and below. That is where they look from the start.
    w = new Watcher(true);
    w.power(true);
    const usual = () => [face({ side: 32, down: 0.72 })];
    wait(4, usual);
    w.begin(now, (n) => said.push(n));
    wait(60, usual);
    expect(said).toEqual([]);
    wait(10, () => [face({ side: -10, down: 0.6 })]);
    expect(kinds()).toEqual(['aside']);
  });

  it('does not say that nobody is there when it cannot see', () => {
    wait(10, () => [], { dark: true });
    expect(kinds()).toEqual(['blind']);
    expect(w.view.sees).toBe('dark');
    // Dark, and still found: that is enough.
    wait(5, () => [face()], { dark: true });
    wait(5);
    expect(last().kind).toBe('blind');
    expect(last().lasted).not.toBeNull();
    // A still picture held in front of the camera.
    wait(6, () => [face()], { same: true });
    expect(kinds()).toEqual(['blind', 'blind']);
    expect(w.view.sees).toBe('still');
  });

  it('notices a camera that is turned off, but not one that cannot be checked', () => {
    w.power(false);
    for (let i = 0; i < 20; i++) w.tick((now += 500));
    expect(kinds()).toEqual(['blind']);
    w.power(true);
    wait(3);
    expect(last().lasted).toBeGreaterThan(8_000);
    w.power(true, false);
    for (let i = 0; i < 20; i++) w.tick((now += 500));
    expect(said).toHaveLength(2);
  });

  it('notices at once that the page is left, and what the camera saw stops there', () => {
    wait(6, () => []);
    w.hidden((now += 100));
    expect(kinds()).toEqual(['absent', 'left']);
    expect(said.map((n) => n.lasted === null)).toEqual([true, false, true]);
    now += 12_000;
    w.look({ at: now, faces: [], dark: false, same: false });
    w.shown(now);
    expect(last()).toMatchObject({ kind: 'left', lasted: 12_000 });
    // The time away was watched by nobody.
    w.spent();
    wait(1);
    expect(w.spent().watched).toBeLessThanOrEqual(1_000);
  });

  it('notices another window in front, and pasted text', () => {
    w.focused(false);
    wait(2);
    w.focused(true);
    wait(3);
    expect(said).toEqual([]);
    w.focused(false);
    wait(8);
    w.focused(true);
    wait(3);
    w.pasted(now);
    expect(said.map((n) => n.kind)).toEqual(['window', 'window', 'pasted']);
    expect(said[1]!.lasted).toBeGreaterThan(AFTER.window);
  });

  it('counts nothing from before the round, and ends everything with it', () => {
    w = new Watcher(true);
    w.power(true);
    wait(30, () => []);
    w.begin(now, (n) => said.push(n));
    const began = now;
    wait(3, () => []);
    expect(said).toEqual([]);
    wait(3, () => []);
    expect(said[0]).toMatchObject({ kind: 'absent', from: began });
    w.end(now);
    expect(last().lasted).toBe(6_000);
    wait(20, () => []);
    expect(said).toHaveLength(2);
  });

  it('stops telling when it has told enough, and never ends what it did not tell', () => {
    for (let i = 0; i < 80; i++) {
      w.hidden((now += 1_000));
      w.shown((now += 1_000));
    }
    expect(new Set(said.map((n) => n.id)).size).toBe(60);
    expect(said).toHaveLength(120);
  });

  it('watches only the page when that is all that was asked', () => {
    w = new Watcher(false);
    w.begin(now, (n) => said.push(n));
    wait(20, () => []);
    w.hidden(now);
    expect(kinds()).toEqual(['left']);
    expect(w.spent().watched).toBe(0);
  });
});
