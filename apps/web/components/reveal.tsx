'use client';

import { cardName } from '@magician/trick';
import { useEffect, useState, type CSSProperties } from 'react';
import { CardFace, readCard } from './card-face';

interface RevealProps {
  code: string;
  /**
   * Rendered card width in pixels. Left out, the card sizes itself from the table it sits on
   * with container units, so it never measures after load and never jumps.
   */
  size?: number;
}

/** Width the SVG draws at before CSS fits it to the table. Only the aspect ratio matters. */
const DRAW_W = 280;

/** How long the card takes to lift and turn, in milliseconds. The stylesheet reads it as --reveal-ms. */
export const REVEAL_MS = 1150;

/** Share of the turn at which the face has come round: the 74% frame of reveal-flip in globals.css. */
const FACE_LANDS = 0.74;

/**
 * When the caption names the card: the moment the face lands, so the name and the face arrive
 * together. The reveal only reaches the stage once the magician has said the name out loud,
 * so the caption confirms what was said and spoils nothing. The stylesheet reads it as --name-at.
 */
export const REVEAL_NAME_AT = Math.round(REVEAL_MS * FACE_LANDS);

const TIMING = { '--reveal-ms': `${REVEAL_MS}ms`, '--name-at': `${REVEAL_NAME_AT}ms` } as CSSProperties;

/** The visitor's card: lifts off the table, turns over and settles in front. */
export function Reveal({ code, size }: RevealProps) {
  const card = readCard(code);
  const name = card ? cardName(card) : '';
  const fixed = size !== undefined;
  const draw = size ?? DRAW_W;
  const box: CSSProperties | undefined = fixed
    ? ({ width: size, height: (size * 88) / 63, '--w': `${size}px` } as CSSProperties)
    : undefined;

  // The caption is the only voice of the reveal. It mounts empty and gets the name once the
  // card has turned, so screen readers hear the change, and hear it once.
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const id = setTimeout(() => setSpoken(name), still ? 0 : REVEAL_NAME_AT);
    return () => clearTimeout(id);
  }, [name]);

  return (
    <figure className="reveal flex flex-col items-center" style={TIMING}>
      <div className={`reveal-travel relative${fixed ? '' : ' reveal-fit'}`} style={box} aria-hidden>
        <div className="reveal-shadow" />
        <div className="reveal-flip h-full w-full">
          <div className="reveal-side">
            <div className="card-body">
              <CardFace code={code} size={draw} faceDown />
            </div>
          </div>
          <div className="reveal-side reveal-side--face">
            <div className="card-body relative">
              <CardFace code={code} size={draw} />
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
