import { useId } from 'react';
import { parseCard, cardName, type Card, type Suit } from '@magician/trick';
import { Pip, RED_SUITS } from '@/lib/suits';
import { CARD_H, CARD_RADIUS, CARD_W, PIP_LAYOUT } from '@/lib/pips';

const INK_RED = 'var(--ink-red)';
const INK_BLACK = 'var(--ink-black)';

interface CardFaceProps {
  code: string;
  faceDown?: boolean;
  /** Rendered width in pixels. Height follows the 63 x 88 card. */
  size?: number;
}

const warned = new Set<string>();

/** Parses a card code, or warns once and returns null, so one bad code never blanks the stage. */
export function readCard(code: string): Card | null {
  try {
    return parseCard(code);
  } catch {
    if (!warned.has(code)) {
      warned.add(code);
      console.warn(`Unknown card code, showing the back instead: ${JSON.stringify(code)}`);
    }
    return null;
  }
}

export function CardFace({ code, faceDown = false, size = 120 }: CardFaceProps) {
  const card = readCard(code);
  const showFace = card !== null && !faceDown;
  const height = (size * CARD_H) / CARD_W;
  return (
    <svg
      className="card-svg"
      width={size}
      height={height}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      role="img"
      aria-label={showFace ? cardName(card) : 'A face down card'}
    >
      {showFace ? <Face card={card} /> : <Back />}
    </svg>
  );
}

function Stock() {
  return (
    <rect
      x={0.25}
      y={0.25}
      width={CARD_W - 0.5}
      height={CARD_H - 0.5}
      rx={CARD_RADIUS}
      fill="var(--card-stock)"
      stroke="var(--card-edge)"
      strokeWidth={0.5}
    />
  );
}

function Face({ card }: { card: Card }) {
  const ink = RED_SUITS.has(card.suit) ? INK_RED : INK_BLACK;
  return (
    <g>
      <Stock />
      <g fill={ink}>
        <Index card={card} />
        <g transform={`rotate(180 ${CARD_W / 2} ${CARD_H / 2})`}>
          <Index card={card} />
        </g>
        <Centre card={card} ink={ink} />
      </g>
    </g>
  );
}

function Index({ card }: { card: Card }) {
  const ten = card.rank === '10';
  return (
    <g>
      <text
        x={6.4}
        y={11.6}
        textAnchor="middle"
        className="card-index"
        fontSize={ten ? 8.2 : 9}
        letterSpacing={ten ? -0.7 : 0}
      >
        {card.rank}
      </text>
      <Pip suit={card.suit} x={6.4} y={16.6} size={5} />
    </g>
  );
}

function Centre({ card, ink }: { card: Card; ink: string }) {
  if (card.rank === 'A') {
    const big = card.suit === 'S' ? 30 : 22;
    return <Pip suit={card.suit} x={CARD_W / 2} y={CARD_H / 2} size={big} />;
  }
  if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') {
    return <Court rank={card.rank} suit={card.suit} ink={ink} />;
  }
  const spots = PIP_LAYOUT[card.rank] ?? [];
  return (
    <g>
      {spots.map((spot, i) => (
        <Pip
          key={i}
          suit={card.suit}
          x={spot.x}
          y={spot.y}
          size={11}
          flip={spot.y > CARD_H / 2 + 0.5}
        />
      ))}
    </g>
  );
}

// Courts are typographic: an engraved panel, one large letter, the suit above and below.
const FRAME = { x: 11.5, y: 8, w: 40, h: 72 };

function Court({ rank, suit, ink }: { rank: 'J' | 'Q' | 'K'; suit: Suit; ink: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const hatch = `hatch-${id}`;
  const inner = { x: FRAME.x + 1.4, y: FRAME.y + 1.4, w: FRAME.w - 2.8, h: FRAME.h - 2.8 };
  return (
    <g>
      <defs>
        <pattern id={hatch} width={1.3} height={1.3} patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <path d="M0 0.65 H1.3" stroke={ink} strokeWidth={0.16} strokeOpacity={0.55} />
        </pattern>
      </defs>
      <rect x={FRAME.x} y={FRAME.y} width={FRAME.w} height={FRAME.h} rx={0.8} fill="none" stroke={ink} strokeWidth={0.5} />
      <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} rx={0.4} fill={`url(#${hatch})`} fillOpacity={0.5} stroke={ink} strokeWidth={0.22} />
      <rect x={CARD_W / 2 - 11.5} y={CARD_H / 2 - 15} width={23} height={30} rx={0.6} fill="var(--card-stock)" stroke={ink} strokeWidth={0.22} />
      <text x={CARD_W / 2} y={CARD_H / 2 + 8.6} textAnchor="middle" className="card-court" fontSize={24}>
        {rank}
      </text>
      <Pip suit={suit} x={CARD_W / 2} y={FRAME.y + 10} size={7.5} />
      <Pip suit={suit} x={CARD_W / 2} y={FRAME.y + FRAME.h - 10} size={7.5} flip />
    </g>
  );
}

function Back() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const lattice = `lattice-${id}`;
  const cx = CARD_W / 2;
  const cy = CARD_H / 2;
  const lozenge = (rx: number, ry: number) =>
    `M${cx} ${cy - ry} L${cx + rx} ${cy} L${cx} ${cy + ry} L${cx - rx} ${cy} Z`;
  return (
    <g>
      <Stock />
      <defs>
        <pattern id={lattice} width={3} height={3} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 H3 M0 0 V3" stroke="var(--card-stock)" strokeWidth={0.2} />
          <rect x={1.1} y={1.1} width={0.8} height={0.8} fill="var(--card-stock)" />
        </pattern>
      </defs>
      <rect x={3.6} y={3.6} width={CARD_W - 7.2} height={CARD_H - 7.2} rx={1.6} fill="var(--ink-back)" />
      <rect
        x={5.1}
        y={5.1}
        width={CARD_W - 10.2}
        height={CARD_H - 10.2}
        rx={1}
        fill="none"
        stroke="var(--card-stock)"
        strokeWidth={0.3}
      />
      <rect x={6.4} y={6.4} width={CARD_W - 12.8} height={CARD_H - 12.8} rx={0.5} fill={`url(#${lattice})`} />
      <path d={lozenge(11, 15.5)} fill="var(--ink-back)" stroke="var(--card-stock)" strokeWidth={0.3} />
      <path d={lozenge(8.6, 12.1)} fill="none" stroke="var(--card-stock)" strokeWidth={0.2} />
      <path d={lozenge(2.6, 3.7)} fill="var(--card-stock)" />
    </g>
  );
}
