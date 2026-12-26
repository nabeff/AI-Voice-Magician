'use client';

import { useEffect, useRef } from 'react';

interface VoiceMeterProps {
  /** The magician's voice level, 0 to 1. */
  magician: number;
  /** The visitor's microphone level, 0 to 1. */
  visitor: number;
}

export interface Column {
  magician: number;
  visitor: number;
}

/** The strip, in SVG units. */
const W = 232;
const H = 44;
export const STRIP_MID = H / 2;
/** One column: a 2 unit bar and a 2 unit gap. */
const COL = 4;
const COLUMNS = Math.ceil(W / COL) + 1;
/** The longest bar either side of the line, and the gap it keeps from the line. */
const REACH = 17;
const GAP = 2.5;
/** A new column this often, in ms: the strip holds about four seconds of the conversation. */
const SAMPLE_MS = 64;
/** Samples with nobody talking and an empty strip before the loop sleeps. */
const QUIET_SAMPLES = 8;

function clampLevel(level: number): number {
  return Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
}

/** Adds the newest column on the right and lets the oldest fall off the left. */
export function pushColumn(history: Column[], column: Column, size = COLUMNS): Column[] {
  const next = [...history, column];
  return next.length > size ? next.slice(next.length - size) : next;
}

/**
 * One side of the strip as a path of short vertical strokes: the magician's above the line,
 * the visitor's below it. Silence draws nothing. `shift` slides every column left, for the
 * smooth scroll between samples.
 */
export function barsPath(history: Column[], side: keyof Column, shift: number): string {
  const sign = side === 'magician' ? -1 : 1;
  let d = '';
  history.forEach((column, i) => {
    // A square root, so quiet syllables still show. Caps are round, so a short bar is a dot.
    const reach = Math.sqrt(column[side]) * REACH;
    if (reach < 0.6) return;
    const x = W - (history.length - 1 - i) * COL - 1 - shift;
    if (x < -2) return;
    const from = STRIP_MID + sign * GAP;
    d += `M${x.toFixed(2)} ${from.toFixed(2)}V${(from + sign * reach).toFixed(2)}`;
  });
  return d;
}

/**
 * Both voices at the table, as one conversation: the magician's in ivory above the line, the
 * visitor's in card red below it, scrolling left as the talk goes on. With reduced motion the
 * strip holds still and only the speaker's name lights up.
 */
export function VoiceMeter({ magician, visitor }: VoiceMeterProps) {
  const top = useRef<SVGPathElement | null>(null);
  const bottom = useRef<SVGPathElement | null>(null);
  const names = useRef<{ magician: HTMLSpanElement | null; visitor: HTMLSpanElement | null }>({
    magician: null,
    visitor: null,
  });
  const target = useRef<Column>({ magician: 0, visitor: 0 });
  const wake = useRef<() => void>(() => {});
  const safe = { magician: clampLevel(magician), visitor: clampLevel(visitor) };
  target.current = safe;

  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let history: Column[] = [];
    const smooth: Column = { magician: 0, visitor: 0 };
    let lastSample = 0;
    let quiet = 0;
    let sampler: ReturnType<typeof setInterval> | undefined;
    let frame = 0;

    const paint = (shift: number) => {
      top.current?.setAttribute('d', barsPath(history, 'magician', shift));
      bottom.current?.setAttribute('d', barsPath(history, 'visitor', shift));
    };

    // A column every SAMPLE_MS, on a timer, so the strip keeps time even when frames are scarce.
    const sample = () => {
      for (const who of ['magician', 'visitor'] as const) {
        const goal = target.current[who];
        // Fast attack, slower release, per voice.
        smooth[who] += (goal - smooth[who]) * (goal > smooth[who] ? 0.6 : 0.3);
        if (!Number.isFinite(smooth[who])) smooth[who] = 0;
        const el = names.current[who];
        if (el) el.style.opacity = (0.5 + 0.5 * Math.min(1, smooth[who] * 3)).toFixed(3);
      }
      if (!still) {
        history = pushColumn(history, { magician: smooth.magician, visitor: smooth.visitor });
        lastSample = performance.now();
        paint(0);
      }
      const silent = smooth.magician < 0.01 && smooth.visitor < 0.01;
      const empty = still || history.every((c) => c.magician < 0.01 && c.visitor < 0.01);
      quiet = silent && empty ? quiet + 1 : 0;
      if (quiet > QUIET_SAMPLES) stop();
    };

    // Between columns, frames slide the strip left so the scroll is smooth.
    const glide = () => {
      frame = 0;
      if (!sampler) return;
      paint(Math.min(COL, ((performance.now() - lastSample) / SAMPLE_MS) * COL));
      frame = requestAnimationFrame(glide);
    };

    const stop = () => {
      clearInterval(sampler);
      sampler = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      history = [];
    };
    const start = () => {
      if (sampler || document.hidden) return;
      quiet = 0;
      lastSample = performance.now();
      sampler = setInterval(sample, SAMPLE_MS);
      if (!still) frame = requestAnimationFrame(glide);
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    wake.current = start;
    document.addEventListener('visibilitychange', onVisibility);
    start();
    return () => {
      wake.current = () => {};
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, []);

  // A voice wakes the loop if it was resting.
  useEffect(() => {
    if (safe.magician > 0 || safe.visitor > 0) wake.current();
  }, [safe.magician, safe.visitor]);

  return (
    <div className="voices" role="group" aria-label="Voices">
      <div className="voices-names" aria-hidden>
        <span
          ref={(el) => {
            names.current.magician = el;
          }}
          className="voices-name voices-name--magician"
        >
          Magician
        </span>
        <span
          ref={(el) => {
            names.current.visitor = el;
          }}
          className="voices-name voices-name--visitor"
        >
          You
        </span>
      </div>
      <svg className="voices-strip" viewBox={`0 0 ${W} ${H}`} aria-hidden focusable="false">
        <defs>
          {/* Older talk fades out to the left: an alpha mask, nothing is painted with it. */}
          <linearGradient id="voices-fade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.38" stopColor="#fff" stopOpacity="1" />
          </linearGradient>
          <mask id="voices-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <rect width={W} height={H} fill="url(#voices-fade)" />
          </mask>
        </defs>
        <line className="voices-line" x1={0} x2={W} y1={STRIP_MID} y2={STRIP_MID} />
        <g mask="url(#voices-mask)">
          <path ref={top} className="voices-bars voices-bars--magician" d="" />
          <path ref={bottom} className="voices-bars voices-bars--visitor" d="" />
        </g>
      </svg>
      <span className="sr-only" role="meter" aria-label="The magician's voice" aria-valuemin={0} aria-valuemax={1} aria-valuenow={Math.round(safe.magician * 100) / 100} />
      <span className="sr-only" role="meter" aria-label="Your voice" aria-valuemin={0} aria-valuemax={1} aria-valuenow={Math.round(safe.visitor * 100) / 100} />
    </div>
  );
}
