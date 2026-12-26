import type { Rank } from '@magician/trick';

// Pip positions on a 63 x 88 card, laid out the way a standard deck prints them.
// Three columns, a top and a bottom row, and the in between rows that 7 to 10 use.

const L = 19.5;
const C = 31.5;
const R = 43.5;

const TOP = 18;
const BOTTOM = 70;
const MID = (TOP + BOTTOM) / 2;
const ROW_2 = TOP + (BOTTOM - TOP) / 3;
const ROW_3 = TOP + ((BOTTOM - TOP) * 2) / 3;

export interface PipSpot {
  x: number;
  y: number;
}

const pair = (y: number): PipSpot[] => [
  { x: L, y },
  { x: R, y },
];

export const PIP_LAYOUT: Partial<Record<Rank, PipSpot[]>> = {
  '2': [{ x: C, y: TOP }, { x: C, y: BOTTOM }],
  '3': [{ x: C, y: TOP }, { x: C, y: MID }, { x: C, y: BOTTOM }],
  '4': [...pair(TOP), ...pair(BOTTOM)],
  '5': [...pair(TOP), { x: C, y: MID }, ...pair(BOTTOM)],
  '6': [...pair(TOP), ...pair(MID), ...pair(BOTTOM)],
  '7': [...pair(TOP), { x: C, y: (TOP + MID) / 2 }, ...pair(MID), ...pair(BOTTOM)],
  '8': [
    ...pair(TOP),
    { x: C, y: (TOP + MID) / 2 },
    ...pair(MID),
    { x: C, y: (MID + BOTTOM) / 2 },
    ...pair(BOTTOM),
  ],
  '9': [...pair(TOP), ...pair(ROW_2), { x: C, y: MID }, ...pair(ROW_3), ...pair(BOTTOM)],
  '10': [
    ...pair(TOP),
    { x: C, y: (TOP + ROW_2) / 2 },
    ...pair(ROW_2),
    ...pair(ROW_3),
    { x: C, y: (ROW_3 + BOTTOM) / 2 },
    ...pair(BOTTOM),
  ],
};

export const CARD_W = 63;
export const CARD_H = 88;
export const CARD_RADIUS = 3;
