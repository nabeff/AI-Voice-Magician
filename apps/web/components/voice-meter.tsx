'use client';

import { useEffect, useRef } from 'react';

interface VoiceMeterProps {
  /** Voice level, 0 to 1. */
  level: number;
}

/** The drawing, in SVG units. It scales as one piece, so the pins stay round. */
const W = 200;
const H = 40;
const PIN = 3; // pin centre from each end
const SPAN = W - PIN * 2;
const SWING = 17; // the furthest the string moves from rest
const SAMPLES = 48;

/**
 * A plucked string's first few modes: each fits a whole number of half waves between the
 * pins, so the ends never move. The weights fall off and the speeds rise, like a real string.
 */
const MODES = [
  { n: 1, weight: 1, hz: 2.3, phase: 0 },
  { n: 2, weight: 0.55, hz: 3.7, phase: 1.9 },
  { n: 3, weight: 0.34, hz: 5.3, phase: 4.1 },
  { n: 5, weight: 0.18, hz: 7.9, phase: 2.6 },
];
const WEIGHTS = MODES.reduce((sum, m) => sum + m.weight, 0);

/** Frames of silence, with the string at rest, before the loop sleeps. About half a second. */
const QUIET_FRAMES = 30;

function clampLevel(level: number): number {
  return Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
}

/**
 * The string at time `ms`, as points from pin to pin: x from 0 to 1, y from -1 to 1 times
 * `amplitude`. Straight at amplitude 0, and pinned at both ends always.
 */
export function stringPoints(amplitude: number, ms: number): [number, number][] {
  const t = ms / 1000;
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = i / SAMPLES;
    if (amplitude === 0 || i === 0 || i === SAMPLES) return [x, 0];
    let y = 0;
    for (const m of MODES) y += m.weight * Math.sin(m.n * Math.PI * x) * Math.sin(2 * Math.PI * m.hz * t + m.phase);
    return [x, (amplitude * y) / WEIGHTS];
  });
}

/** A smooth path through the points: straight between midpoints, curving at each sample. */
function pathFor(points: [number, number][]): string {
  const px = points.map(([x, y]) => [PIN + x * SPAN, H / 2 + y * SWING] as const);
  let d = `M${px[0]![0].toFixed(2)} ${px[0]![1].toFixed(2)}`;
  for (let i = 1; i < px.length - 1; i++) {
    const [x, y] = px[i]!;
    const [nx, ny] = px[i + 1]!;
    d += ` Q${x.toFixed(2)} ${y.toFixed(2)} ${((x + nx) / 2).toFixed(2)} ${((y + ny) / 2).toFixed(2)}`;
  }
  const last = px.at(-1)!;
  return `${d} L${last[0].toFixed(2)} ${last[1].toFixed(2)}`;
}

const REST = pathFor(stringPoints(0, 0));

/**
 * The blur a ringing string leaves to the eye: the lens between its furthest swings either
 * side, widest in the middle and closing at the pins.
 */
function lensFor(amplitude: number): string {
  const reach = amplitude * 0.8;
  // One edge from pin to pin, the other back again.
  const edge = (side: 1 | -1, back: boolean): [number, number][] =>
    Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const x = back ? 1 - i / SAMPLES : i / SAMPLES;
      return [x, side * reach * Math.sin(Math.PI * x)];
    });
  return `${pathFor(edge(-1, false))} ${pathFor(edge(1, true)).replace(/^M/, 'L')} Z`;
}

/**
 * The magician's voice: a string strung between two pins at the foot of the table. His voice
 * plucks it; in silence it lies taut and still. With reduced motion it never moves, it only
 * brightens while he speaks.
 */
export function VoiceMeter({ level }: VoiceMeterProps) {
  const string = useRef<SVGPathElement | null>(null);
  const lens = useRef<SVGPathElement | null>(null);
  const pins = useRef<SVGGElement | null>(null);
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
      const path = string.current;
      if (!path) return;
      // The level is loudness: a square root lets quiet syllables still move the string.
      const amplitude = still ? 0 : Math.min(1, Math.sqrt(smooth) * 1.35);
      const resting = amplitude < 0.004;
      path.setAttribute('d', resting ? REST : pathFor(stringPoints(amplitude, t)));
      lens.current?.setAttribute('d', resting ? '' : lensFor(amplitude));
      const glow = Math.min(1, smooth * 2.2);
      path.style.opacity = (0.5 + 0.5 * glow).toFixed(3);
      pins.current?.style.setProperty('opacity', (0.55 + 0.35 * glow).toFixed(3));
    };

    const tick = (t: number) => {
      frame = 0;
      // Fast attack, slow release: a pluck rings on a little after the word.
      const goal = target.current;
      smooth += (goal - smooth) * (goal > smooth ? 0.4 : 0.07);
      if (!Number.isFinite(smooth)) smooth = 0;
      quiet = goal < 0.002 && smooth < 0.002 ? quiet + 1 : 0;
      if (quiet > QUIET_FRAMES) {
        // Silence, and the string has settled: rest it and stop asking for frames.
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
      className="voice-string"
      role="meter"
      aria-label="The magician's voice"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Math.round(safe * 100) / 100}
    >
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden focusable="false">
        <path ref={lens} d="" className="voice-string-lens" />
        <path ref={string} d={REST} className="voice-string-line" style={{ opacity: 0.5 }} />
        <g ref={pins} className="voice-string-pins" style={{ opacity: 0.55 }}>
          <circle cx={PIN} cy={H / 2} r={2.5} />
          <circle cx={W - PIN} cy={H / 2} r={2.5} />
        </g>
      </svg>
    </div>
  );
}
