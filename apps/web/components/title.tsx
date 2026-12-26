import type { Suit } from '@magician/trick';
import type { CSSProperties } from 'react';
import { Pip, RED_SUITS } from '@/lib/suits';

const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

/** The four suits in a row, the way a card box prints them under its name. */
function SuitRow() {
  return (
    <svg width="76" height="12" viewBox="0 0 76 12" className="suit-row" aria-hidden>
      {SUITS.map((suit, i) => (
        <g
          key={suit}
          className="suit-row-pip"
          style={{ '--n': i } as CSSProperties}
          fill={RED_SUITS.has(suit) ? 'var(--felt-red)' : 'var(--chalk)'}
        >
          <Pip suit={suit} x={8 + i * 20} y={6} size={10} />
        </g>
      ))}
    </svg>
  );
}

/**
 * The name of the show, set like the label on a card box: a small spaced THE between hairlines,
 * the name large and tight under it, the four suits below. Held over the deck while nobody is
 * seated, and lifted away when the show begins.
 */
export function HeroTitle({ away }: { away: boolean }) {
  return (
    <div className="hero-title" data-away={away || undefined}>
      <h1 className="hero-lockup" aria-label="The Magician">
        <span className="hero-the" aria-hidden>
          <span className="hero-rule hero-rule--left" />
          <span className="hero-the-word">The</span>
          <span className="hero-rule hero-rule--right" />
        </span>
        <span className="hero-word" aria-hidden>
          <span>Magician</span>
        </span>
      </h1>
      <SuitRow />
    </div>
  );
}

/** The same name, small and spaced, in the corner while the show runs. */
export function CornerMark({ shown }: { shown: boolean }) {
  return (
    <p className="corner-mark" data-shown={shown || undefined} aria-hidden={!shown}>
      <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden>
        <g fill="var(--chalk)">
          <Pip suit="S" x={5} y={5} size={10} />
        </g>
      </svg>
      The Magician
    </p>
  );
}
