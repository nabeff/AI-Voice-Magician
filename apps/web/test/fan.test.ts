import { describe, expect, it } from 'vitest';
import { layoutFan } from '@/lib/fan';
import { CARD_H, CARD_W } from '@/lib/pips';

const codes = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`);

/** The farthest any corner of any card reaches from the table centre, turn included. */
function reach(fan: ReturnType<typeof layoutFan>) {
  const w = fan.cardWidth;
  const h = (w * CARD_H) / CARD_W;
  let x = 0;
  let y = 0;
  for (const card of fan.cards) {
    const a = (card.rotate * Math.PI) / 180;
    const dx = Math.abs(Math.cos(a)) * (w / 2) + Math.abs(Math.sin(a)) * (h / 2);
    const dy = Math.abs(Math.sin(a)) * (w / 2) + Math.abs(Math.cos(a)) * (h / 2);
    x = Math.max(x, Math.abs(card.x) + dx);
    y = Math.max(y, Math.abs(card.y) + dy);
  }
  return { x, y };
}

describe('layoutFan', () => {
  it('deals big cards on a wide table', () => {
    expect(layoutFan(codes(26), 1392, 640).cardWidth).toBeGreaterThanOrEqual(170);
  });

  it('keeps every spread size on the table, wide and on a phone', () => {
    for (const [width, height] of <[number, number][]>[
      [1392, 640],
      [358, 520],
    ]) {
      for (const n of [3, 8, 13, 26, 27]) {
        const { x, y } = reach(layoutFan(codes(n), width, height));
        expect(x).toBeLessThanOrEqual(width / 2);
        expect(y).toBeLessThanOrEqual(height / 2);
      }
    }
  });
});
