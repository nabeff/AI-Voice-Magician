import type { CSSProperties } from 'react';
import { CardFace } from './card-face';
import { jitter } from '@/lib/noise';

/** Cards drawn in the stack. The rest of the deck hides under them. */
const LAYERS = 7;

/**
 * rest: squared up and still.
 * riffle: every few seconds the top cards flick up off the thumb and settle again.
 * shuffle: the deck splits into two halves that riffle back together, over and over.
 */
export type DeckMotion = 'rest' | 'riffle' | 'shuffle';

/** The deck, face down in a neat stack at the centre of the table. */
export function Deck({ motion = 'rest' }: { motion?: DeckMotion }) {
  return (
    <div className="deck" data-motion={motion} role="img" aria-label="A deck of cards, face down">
      {Array.from({ length: LAYERS }, (_, i) => {
        const key = `deck-${i}`;
        // Each card sits a hair up and left of the one under it, a touch off square.
        const slot = {
          transform: `translate(${-i * 0.45 + jitter(key, 'x') * 0.5}px, ${-i * 0.9}px) rotate(${jitter(key, 'r') * 0.7}deg)`,
          zIndex: i,
          // Shuffle: alternate cards go to alternate hands, and come back in the other order.
          '--i': i,
          '--side': i % 2 === 0 ? -1 : 1,
          '--z-rest': i,
          '--z-mixed': LAYERS - 1 - i,
        } as CSSProperties;
        return (
          <div key={key} className={i === 0 ? 'deck-card deck-card--base' : 'deck-card'} style={slot} aria-hidden>
            <div className="deck-move">
              <CardFace code="AS" size={128} faceDown />
            </div>
          </div>
        );
      })}
    </div>
  );
}
