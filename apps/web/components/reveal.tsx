'use client';

import { cardName, parseCard } from '@magician/trick';
import type { CSSProperties } from 'react';
import { CardFace } from './card-face';

interface RevealProps {
  code: string;
  /** Rendered card width in pixels. */
  size?: number;
}

/** The visitor's card: lifts off the table, turns over and settles in front. */
export function Reveal({ code, size = 260 }: RevealProps) {
  const name = cardName(parseCard(code));
  const height = (size * 88) / 63;
  const box: CSSProperties = { width: size, height, '--w': `${size}px` } as CSSProperties;
  return (
    <figure className="reveal flex flex-col items-center" aria-live="polite">
      <div className="reveal-travel relative" style={box}>
        <div className="reveal-shadow" aria-hidden />
        <div className="reveal-flip h-full w-full">
          <div className="reveal-side" aria-hidden>
            <div className="card-body">
              <CardFace code={code} size={size} faceDown />
            </div>
          </div>
          <div className="reveal-side reveal-side--face">
            <div className="card-body relative">
              <CardFace code={code} size={size} />
              <div className="reveal-sheen" aria-hidden />
            </div>
          </div>
        </div>
      </div>
      <figcaption className="reveal-caption mt-[clamp(28px,5vh,48px)] text-[clamp(22px,2.4vw,30px)] font-medium tracking-[-0.015em] text-chalk">
        {name}
      </figcaption>
    </figure>
  );
}
