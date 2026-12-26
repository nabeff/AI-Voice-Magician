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

/** Frames of silence, with the bars at rest, before the loop sleeps. About half a second. */
const QUIET_FRAMES = 30;

function clampLevel(level: number): number {
  return Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
}

/** A short row of hairline bars that breathe with the voice. Flat dots in silence. */
export function VoiceMeter({ level }: VoiceMeterProps) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const target = useRef(0);
  const wake = useRef<() => void>(() => {});
  const safe = clampLevel(level);
  target.current = safe;

  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let smooth = 0;
    let quiet = 0;
    let frame = 0;

    const paint = (t: number) => {
      bars.current.forEach((bar, i) => {
        if (!bar) return;
        const wobble = still
          ? 1
          : 0.5 + 0.5 * Math.abs(Math.sin(t / (110 + i * 17) + i * 2.1));
        const h = MIN_H + (MAX_H - MIN_H) * smooth * (ENVELOPE[i] ?? 0) * wobble;
        bar.style.height = `${Math.max(MIN_H, h).toFixed(2)}px`;
        bar.style.opacity = String(0.32 + 0.5 * Math.min(1, smooth * 1.4) * (ENVELOPE[i] ?? 0));
      });
    };

    const tick = (t: number) => {
      frame = 0;
      // Fast attack, slow release, like a VU needle.
      const goal = target.current;
      smooth += (goal - smooth) * (goal > smooth ? 0.35 : 0.08);
      if (!Number.isFinite(smooth)) smooth = 0;
      quiet = goal < 0.002 && smooth < 0.002 ? quiet + 1 : 0;
      if (quiet > QUIET_FRAMES) {
        // Silence, and the bars have settled: rest as flat dots and stop asking for frames.
        smooth = 0;
        paint(t);
        return;
      }
      paint(t);
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (frame || document.hidden) return;
      quiet = 0;
      frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (target.current > 0) {
        start();
      }
    };

    wake.current = start;
    document.addEventListener('visibilitychange', onVisibility);
    start();
    return () => {
      wake.current = () => {};
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(frame);
    };
  }, []);

  // A new level wakes the loop if it was resting.
  useEffect(() => {
    if (safe > 0) wake.current();
  }, [safe]);

  return (
    <div
      className="flex items-center gap-[6px]"
      style={{ height: MAX_H }}
      role="meter"
      aria-label="Voice level"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Math.round(safe * 100) / 100}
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
