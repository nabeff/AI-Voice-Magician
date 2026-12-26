'use client';

import { cardName } from '@magician/trick';
import { useEffect, useState, type CSSProperties } from 'react';
import { CardFace, readCard } from './card-face';

interface RevealProps {
  code: string;
  /** Rendered card width in pixels. */
  size?: number;
}

/** When the face has turned, in milliseconds. The caption speaks then, not before. */
export const REVEAL_NAME_AT = 900;

/** The visitor's card: lifts off the table, turns over and settles in front. */
export function Reveal({ code, size = 260 }: RevealProps) {
  const card = readCard(code);
  const name = card ? cardName(card) : '';
  const height = (size * 88) / 63;
  const box: CSSProperties = { width: size, height, '--w': `${size}px` } as CSSProperties;

  // The caption is the only voice of the reveal. It mounts empty and gets the name once the
  // card has turned, so screen readers hear the change, and hear it once.
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const id = setTimeout(() => setSpoken(name), still ? 0 : REVEAL_NAME_AT);
    return () => clearTimeout(id);
  }, [name]);

  return (
    <figure className="reveal flex flex-col items-center">
      <div className="reveal-travel relative" style={box} aria-hidden>
        <div className="reveal-shadow" />
        <div className="reveal-flip h-full w-full">
          <div className="reveal-side">
            <div className="card-body">
              <CardFace code={code} size={size} faceDown />
            </div>
          </div>
          <div className="reveal-side reveal-side--face">
            <div className="card-body relative">
              <CardFace code={code} size={size} />
              <div className="reveal-sheen" />
            </div>
          </div>
        </div>
      </div>
      <figcaption
        role="status"
        aria-live="polite"
        className="reveal-caption mt-[clamp(28px,5vh,48px)] min-h-[1.5em] text-[clamp(22px,2.4vw,30px)] font-medium tracking-[-0.015em] text-chalk"
      >
        {spoken}
      </figcaption>
    </figure>
  );
}
