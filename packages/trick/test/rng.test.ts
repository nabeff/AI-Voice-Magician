import { expect, test } from 'vitest';
import { createRng, shuffle } from '../src/index';

test('rng is deterministic per seed', () => {
  const a = createRng(42), b = createRng(42);
  expect([a(), a(), a()]).toEqual([b(), b(), b()]);
});
test('shuffle keeps every item and does not mutate', () => {
  const src = [...Array(52).keys()];
  const out = shuffle(src, createRng(7));
  expect([...out].sort((x, y) => x - y)).toEqual(src);
  expect(src).toEqual([...Array(52).keys()]);
  expect(out).not.toEqual(src);
});
