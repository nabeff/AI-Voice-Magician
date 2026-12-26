import { describe, expect, test } from 'vitest';
import { DECK, answer, cardCode, closestCards, honestAnswers, startShow } from '../src/index';

describe('replay', () => {
  test('honestAnswers gives the answers that reveal the card, one per spread', () => {
    const card = cardCode(DECK[37]!);
    const answers = honestAnswers(1027098703, card);
    expect(answers).toHaveLength(7);
    expect(answers.map((a) => a.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    let { state, next } = startShow(1027098703);
    for (const a of answers) {
      if (next.type !== 'spread') throw new Error('expected a spread');
      expect(next.spread.cards.map(cardCode).includes(card)).toBe(a.inSpread);
      ({ state, next } = answer(state, a.inSpread));
    }
    expect(next).toMatchObject({ type: 'reveal', card: DECK[37] });
  });

  test('closestCards ranks every card by how many recorded answers differ from its honest ones', () => {
    const card = cardCode(DECK[12]!);
    const honest = honestAnswers(42, card).map((a) => a.inSpread);
    const slipped = honest.map((yes, i) => (i === 2 || i === 5 ? !yes : yes));
    const ranked = closestCards(42, slipped);
    expect(ranked).toHaveLength(52);
    expect(ranked[0]).toMatchObject({ distance: 0 });
    const mine = ranked.find((r) => r.card === card);
    expect(mine?.distance).toBe(2);
    expect(mine?.wrongSteps).toEqual([3, 6]);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i]!.distance).toBeGreaterThanOrEqual(ranked[i - 1]!.distance);
  });
});
