import { describe, expect, test } from 'vitest';
import { DECK, LOCATE_SETS, answer, cardCode, currentSpread, startShow, truthOf } from '../src/index';

/** Answers truthfully, except it flips the answer at the listed 1-based steps. */
const play = (deckIdx: number, seed: number, wrongSteps: number[]) => {
  let { state, next } = startShow(seed);
  let steps = 0;
  while (next.type === 'spread') {
    steps++;
    const truth = next.spread.cards.some((c) => cardCode(c) === cardCode(DECK[deckIdx]!));
    ({ state, next } = answer(state, wrongSteps.includes(steps) ? !truth : truth));
  }
  return { next, steps };
};

/** Each seed lays the deck out differently, so the guarantees are checked on several layouts. */
const SEEDS = [77, 3, 2026];

describe('engine, recovery', () => {
  test.each(SEEDS)('one wrong answer in the first seven is found and fixed, for every card and position (seed %i)', (seed) => {
    for (let i = 0; i < 52; i++)
      for (let wrong = 1; wrong <= 7; wrong++) {
        const { next, steps } = play(i, seed, [wrong]);
        expect(steps).toBe(11);
        expect(next).toEqual({ type: 'reveal', card: DECK[i], corrected: true });
      }
  });
  test.each(SEEDS)('a slip in the first seven plus a slip in recovery is always caught (seed %i)', (seed) => {
    for (let i = 0; i < 52; i++)
      for (let a = 1; a <= 7; a++)
        for (let b = 8; b <= 11; b++) {
          expect(play(i, seed, [a, b]).next).toEqual({ type: 'fail', reason: 'inconsistent' });
        }
  });
  test('LOCATE_SETS cover every position with a unique code', () => {
    const codes = [0, 1, 2, 3, 4, 5, 6].map((j) =>
      LOCATE_SETS.map((s) => (s.includes(j) ? 1 : 0)).join(''),
    );
    expect(new Set(codes).size).toBe(7);
    expect(codes).not.toContain('000');
  });
  test('truthOf reads data bits, then parity', () => {
    expect(truthOf(5, 0)).toBe(true);
    expect(truthOf(5, 1)).toBe(false);
    expect(truthOf(5, 6)).toBe(false);
    expect(truthOf(1, 6)).toBe(true);
  });
  test('currentSpread throws for an asking state with 11 answers', () => {
    const { state } = startShow(4);
    expect(() => currentSpread({ ...state, answers: Array(11).fill(false) })).toThrow();
  });
  test('two slips in the first seven pass parity unnoticed: a wrong card, not marked corrected', () => {
    const deckIdx = startShow(77).state.order[0] as number; // the card whose secret value is 0
    const { next, steps } = play(deckIdx, 77, [1, 2]);
    expect(steps).toBe(7);
    expect(next.type).toBe('reveal');
    if (next.type === 'reveal') {
      expect(next.corrected).toBe(false);
      expect(next.card).not.toEqual(DECK[deckIdx]);
    }
  });
});
