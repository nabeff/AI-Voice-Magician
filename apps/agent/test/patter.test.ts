import { describe, expect, it } from 'vitest';
import { PATTER, Patter } from '../src/patter';

const BANNED = /\b(set|sets|spread|spreads|group|groups|pile|piles|bit|bits|parity|step|steps)\b/i;

describe('Patter', () => {
  it.each(['yes', 'no', 'present'] as const)('never gives the same %s line twice in a row, across many shows', (kind) => {
    for (let seed = 0; seed < 200; seed++) {
      const patter = new Patter(seed);
      let last = '';
      for (let i = 0; i < 40; i++) {
        const line = patter.next(kind);
        expect(line).not.toBe(last);
        last = line;
      }
    }
  });

  it('uses every line once before any line comes back', () => {
    const patter = new Patter(7);
    const first = PATTER.yes.map(() => patter.next('yes'));
    expect(new Set(first).size).toBe(PATTER.yes.length);
  });

  it('is the same for the same seed, and varies from show to show', () => {
    const order = (seed: number) => {
      const patter = new Patter(seed);
      return Array.from({ length: 10 }, () => patter.next('no')).join('|');
    };
    expect(order(1)).toBe(order(1));
    expect(new Set([order(1), order(2), order(3), order(4)]).size).toBeGreaterThan(1);
  });

  it('never names the method or the mechanics, and has no dashes', () => {
    for (const line of [...PATTER.yes, ...PATTER.no, ...PATTER.present]) {
      expect(line).not.toMatch(BANNED);
      expect(line).not.toMatch(/[\u2014\u2013]/);
    }
  });
});
