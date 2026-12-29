import { describe, expect, it } from 'vitest';
import { asWritten } from './terms';

describe('names of the sea', () => {
  it('are written as they are, and nothing else is touched', () => {
    expect(asWritten('Solas came first. Marpole is about pollution, and mar pole has annexes.')).toBe('SOLAS came first. MARPOL is about pollution, and MARPOL has annexes.');
    expect(asWritten('A pole on the main deck, sir.')).toBe('A pole on the main deck, sir.');
  });
});
