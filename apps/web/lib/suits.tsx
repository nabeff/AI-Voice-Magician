import type { Suit } from '@magician/trick';

// Each suit is drawn in a 100 x 100 box centred on (50, 50).

function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0 Z`;
}

const HEART =
  'M50 92 C46 84 36 74 24 63 C12 52 6 44 6 31 C6 17 16 8 29 8 C38 8 45 13 50 22 ' +
  'C55 13 62 8 71 8 C84 8 94 17 94 31 C94 44 88 52 76 63 C64 74 54 84 50 92 Z';

const SPADE =
  'M50 5 C54 15 64 25 76 35 C88 45 94 52 94 63 C94 75 85 83 73 83 C64 83 57 79 53 72 ' +
  'C54 82 58 89 67 95 L33 95 C42 89 46 82 47 72 C43 79 36 83 27 83 C15 83 6 75 6 63 ' +
  'C6 52 12 45 24 35 C36 25 46 15 50 5 Z';

const DIAMOND =
  'M50 4 C57 18 67 34 80 50 C67 66 57 82 50 96 C43 82 33 66 20 50 C33 34 43 18 50 4 Z';

const CLUB =
  circle(50, 28, 20.5) +
  circle(28.5, 59, 20.5) +
  circle(71.5, 59, 20.5) +
  'M50 40 L36 64 L64 64 Z ' +
  'M50 52 C51 71 56 85 66 95 L34 95 C44 85 49 71 50 52 Z';

export const SUIT_PATH: Record<Suit, string> = {
  H: HEART,
  S: SPADE,
  D: DIAMOND,
  C: CLUB,
};

export const RED_SUITS: ReadonlySet<Suit> = new Set<Suit>(['H', 'D']);

interface PipProps {
  suit: Suit;
  /** Centre of the pip in the parent's units. */
  x: number;
  y: number;
  /** Height of the pip in the parent's units. */
  size: number;
  /** Pips in the lower half of a card are printed upside down. */
  flip?: boolean;
}

export function Pip({ suit, x, y, size, flip = false }: PipProps) {
  const s = size / 100;
  const rotate = flip ? ` rotate(180 50 50)` : '';
  return (
    <path
      d={SUIT_PATH[suit]}
      transform={`translate(${x - size / 2} ${y - size / 2}) scale(${s})${rotate}`}
    />
  );
}
