import { describe, expect, it } from 'vitest';
import { Aloud, aloud } from './thoughts.js';

describe('what a model thinks before it answers', () => {
  it('is left out, wherever the network cuts it', () => {
    const reply = '<reasoning>They said 24 V. Praise < 10 words.</reasoning>\n\nGood. Why does a fuse melt?';
    for (let size = 1; size <= reply.length; size++) {
      const a = new Aloud();
      let heard = '';
      for (let i = 0; i < reply.length; i += size) heard += a.push(reply.slice(i, i + size));
      expect(heard).toBe('Good. Why does a fuse melt?');
    }
  });
  it('may come more than once, and in other words', () => {
    expect(aloud(' <think>\n\n</think>\n<reasoning>x</reasoning>{"mark":3}')).toBe('{"mark":3}');
  });
  it('changes nothing in a reply without it', () => {
    expect(aloud('Good. The answer is a < b.')).toBe('Good. The answer is a < b.');
    expect(aloud('<p>Not one of ours</p>')).toBe('<p>Not one of ours</p>');
    const a = new Aloud();
    expect([a.push('Go'), a.push('od '), a.push('<think>')]).toEqual(['Go', 'od ', '<think>']);
  });
  it('is silence when the answer never comes', () => {
    expect(aloud('<reasoning>I ran out of')).toBe('');
    expect(aloud('  ')).toBe('');
  });
});
