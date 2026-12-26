'use client';

import { useEffect, useRef } from 'react';

interface VoiceMeterProps {
  /** Voice level, 0 to 1. */
  level: number;
}

const BARS = 15;
const MAX_H = 22;
const MIN_H = 2;

// A bell over the row, so the middle bars carry the voice and the ends stay calm.
const ENVELOPE = Array.from({ length: BARS }, (_, i) => {
  const u = (i / (BARS - 1)) * 2 - 1;
  return 0.18 + 0.82 * Math.exp(-u * u * 1.4);
});

/** A short row of hairline bars that breathe with the voice. Flat dots in silence. */
export function VoiceMeter({ level }: VoiceMeterProps) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const target = useRef(level);
  target.current = Math.min(1, Math.max(0, level));

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let smooth = 0;
    let frame = 0;
    const tick = (t: number) => {
      // Fast attack, slow release, like a VU needle.
      const goal = target.current;
      smooth += (goal - smooth) * (goal > smooth ? 0.35 : 0.08);
      bars.current.forEach((bar, i) => {
        if (!bar) return;
        const wobble = still
          ? 1
          : 0.5 + 0.5 * Math.abs(Math.sin(t / (110 + i * 17) + i * 2.1));
        const h = MIN_H + (MAX_H - MIN_H) * smooth * (ENVELOPE[i] ?? 0) * wobble;
        bar.style.height = `${Math.max(MIN_H, h).toFixed(2)}px`;
        bar.style.opacity = String(0.32 + 0.5 * Math.min(1, smooth * 1.4) * (ENVELOPE[i] ?? 0));
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      className="flex items-center gap-[6px]"
      style={{ height: MAX_H }}
      role="meter"
      aria-label="Voice level"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Math.round(level * 100) / 100}
    >
      {ENVELOPE.map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            bars.current[i] = el;
          }}
          className="block w-[2px] rounded-full bg-chalk"
          style={{ height: MIN_H, opacity: 0.32 }}
        />
      ))}
    </div>
  );
}
