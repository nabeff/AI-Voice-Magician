import { expect, test } from 'vitest';
import { DECK, cardCode, cardName, parseCard } from '../src/index';

test('deck has 52 unique cards', () => {
  expect(DECK).toHaveLength(52);
  expect(new Set(DECK.map(cardCode)).size).toBe(52);
});
test('codes round trip', () => {
  for (const c of DECK) expect(parseCard(cardCode(c))).toEqual(c);
});
test('names read naturally', () => {
  expect(cardName(parseCard('QH'))).toBe('Queen of Hearts');
  expect(cardName(parseCard('10S'))).toBe('Ten of Spades');
  expect(cardName(parseCard('AC'))).toBe('Ace of Clubs');
});
test('parseCard rejects junk', () => expect(() => parseCard('ZZ')).toThrow());
