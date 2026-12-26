import { CARD_H, CARD_W } from './pips';
import { jitter } from './noise';

// Lays a spread out as rows of fanned arcs, the way cards look when a magician
// spreads them across the table: each row bows down at the ends and the cards
// turn with it, every card a little off true.

const RATIO = CARD_H / CARD_W;
/** How much of each card stays visible beside its neighbour, as a share of its width. */
const MIN_STEP = 0.4;
const MAX_STEP = 0.6;
/** Rows overlap so the lower row covers only the bottom of the row above. */
const MIN_PITCH = 0.6;
const MAX_PITCH = 1.06;
const SAG = 0.13;
const MAX_TILT = 8;
const MAX_CARD = 150;
const MAX_ROWS = 4;

export interface Placed {
  code: string;
  /** Centre of the card, relative to the centre of the table. */
  x: number;
  y: number;
  /** Degrees. */
  rotate: number;
  order: number;
}

export interface Fan {
  cardWidth: number;
  cards: Placed[];
}

function fit(n: number, rows: number, width: number, height: number) {
  const perRow = Math.ceil(n / rows);
  const byWidth = width / (1 + (perRow - 1) * MIN_STEP);
  const byHeight = height / (RATIO * ((rows - 1) * MIN_PITCH + 1 + SAG * 1.6));
  return { perRow, w: Math.min(byWidth, byHeight, MAX_CARD) };
}

export function layoutFan(codes: readonly string[], width: number, height: number): Fan {
  const n = codes.length;
  const usableH = height * 0.92;
  // Tilted end cards reach past their slot, so keep a margin for the turn.
  const tiltReach = Math.sin((MAX_TILT * Math.PI) / 180) * Math.min(MAX_CARD, width / 3) * RATIO;
  const usableW = width * 0.96 - tiltReach;

  // Take the fewest rows that give a readable card; add a row only for a clear gain.
  let best = { rows: 1, ...fit(n, 1, usableW, usableH) };
  for (let rows = 2; rows <= MAX_ROWS; rows++) {
    const next = { rows, ...fit(n, rows, usableW, usableH) };
    if (next.w > best.w * 1.12) best = next;
  }

  const w = best.w;
  const h = w * RATIO;
  const rows = best.rows;
  const sag = h * SAG;

  const pitch =
    rows === 1
      ? 0
      : Math.min(h * MAX_PITCH, Math.max(h * MIN_PITCH, (usableH - h - sag) / (rows - 1)));
  const blockH = (rows - 1) * pitch + sag;

  const cards: Placed[] = [];
  let order = 0;
  for (let r = 0; r < rows; r++) {
    const row = codes.slice(r * best.perRow, (r + 1) * best.perRow);
    const m = row.length;
    if (m === 0) continue;
    const step = Math.min(w * MAX_STEP, m > 1 ? (usableW - w) / (m - 1) : 0);
    const half = ((m - 1) * step) / 2;
    // Alternate rows lean a touch so the block does not read as a stack of copies.
    const lean = rows > 1 ? (r % 2 === 0 ? -1 : 1) * step * 0.25 : 0;
    const rowY = -blockH / 2 + r * pitch;
    row.forEach((code, i) => {
      const u = m > 1 ? (i / (m - 1)) * 2 - 1 : 0;
      cards.push({
        code,
        x: lean + u * half + jitter(code, 'x') * w * 0.025,
        y: rowY + u * u * sag + jitter(code, 'y') * h * 0.02,
        rotate: u * MAX_TILT + jitter(code, 'r') * 1.6,
        order: order++,
      });
    });
  }

  return { cardWidth: Math.floor(w), cards };
}
