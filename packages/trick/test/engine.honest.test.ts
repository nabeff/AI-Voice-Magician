import { describe, expect, test } from 'vitest';
import { ALL_SPREADS, DECK, MAIN_SPREADS, answer, cardCode, currentSpread, startShow } from '../src/index';

const honest = (deckIdx: number, seed: number) => {
  let { state, next } = startShow(seed);
  let steps = 0;
  while (next.type === 'spread') {
    steps++;
    const inIt = next.spread.cards.some((c) => cardCode(c) === cardCode(DECK[deckIdx]!));
    ({ state, next } = answer(state, inIt));
  }
  return { next, steps };
};

describe('engine, honest shows', () => {
  test('every card is revealed in exactly 7 spreads, across seeds', () => {
    expect(MAIN_SPREADS).toBe(7);
    expect(ALL_SPREADS).toBe(11);
    for (const seed of [1, 2, 99, 123456])
      for (let i = 0; i < 52; i++) {
        const { next, steps } = honest(i, seed);
        expect(steps).toBe(MAIN_SPREADS);
        expect(next).toEqual({ type: 'reveal', card: DECK[i], corrected: false });
      }
  });
  test('spreads hold between 18 and 34 cards and differ between seeds', () => {
    const a = startShow(1).next,
      b = startShow(2).next;
    if (a.type !== 'spread' || b.type !== 'spread') throw new Error();
    expect(a.spread.cards.length).toBeGreaterThanOrEqual(18);
    expect(a.spread.cards.length).toBeLessThanOrEqual(34);
    expect(a.spread.cards.map(cardCode)).not.toEqual(b.spread.cards.map(cardCode));
  });
  test('state is plain JSON and survives a round trip', () => {
    const { state } = startShow(5);
    const again = JSON.parse(JSON.stringify(state));
    expect(currentSpread(again)).toEqual(currentSpread(state));
  });
  test('answering a finished show throws', () => {
    let r = startShow(3);
    for (let k = 0; k < 7; k++) r = answer(r.state, false);
    expect(() => answer(r.state, true)).toThrow();
  });
});
