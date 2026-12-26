'use client';

import { DECK, cardCode } from '@magician/trick';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { CardFace } from '@/components/card-face';
import { HeardMarker } from '@/components/heard-marker';
import { Reveal } from '@/components/reveal';
import { Spread } from '@/components/spread';
import { StageFrame, StageView } from '@/components/stage';
import type { StageState } from '@/lib/stage-state';
import { VoiceMeter } from '@/components/voice-meter';

const SPREADS: string[][] = [
  [
    'QH', '7S', '2D', 'KC', '9H', '4S', 'AD', '10C', '6H', 'JS', '3D', '8C', '5H',
    'KS', '2C', '9D', 'AH', '7C', '4D', 'QS', '10H', '6C', 'JD', '3S', '8H', '5C',
  ],
  [
    'AS', '5D', 'JH', '8S', '2H', '10D', '6S', 'QC', '3H', '9S', 'KD', '4C', '7H',
    '2S', 'QD', '8D', '4H', 'JC', '9C', 'AC', '6D', 'KH', '3C', '10S', '5S', '7D',
  ],
];

const REVEAL_CARD = 'QH';

export type View =
  | 'spread'
  | 'heard'
  | 'reveal'
  | 'deck'
  | 'idle'
  | 'connecting'
  | 'mic'
  | 'error'
  | 'ended'
  | 'greeting'
  | 'show';

const SCREENS: Partial<Record<View, StageState>> = {
  idle: { phase: 'idle' },
  connecting: { phase: 'connecting' },
  mic: { phase: 'mic-blocked' },
  error: { phase: 'error', message: 'The magician could not be reached.' },
  ended: { phase: 'ended' },
  greeting: { phase: 'greeting' },
};

/** A whole show in order, to watch every change between phases. */
const SHOW: StageState[] = [
  { phase: 'idle' },
  { phase: 'connecting' },
  { phase: 'greeting' },
  { phase: 'spread', step: 1, cards: SPREADS[0] ?? [] },
  { phase: 'spread', step: 2, cards: SPREADS[1] ?? [] },
  { phase: 'reveal', card: REVEAL_CARD },
  { phase: 'ended' },
];

interface BenchProps {
  view: View;
  /** Heard view: the answer on the marker. */
  answer: boolean;
  /** Whether the two voices talk, for the voice strip. */
  talk: boolean;
  /** Pauses every animation this many milliseconds in, for still frames. */
  freeze: number | null;
  count: number;
  controls: boolean;
  /** Show view: where to start, and how often to move on by itself (ms, 0 for never). */
  from: number;
  auto: number;
}

export function Bench({ view: initialView, answer, talk, freeze, count, controls, from, auto }: BenchProps) {
  const [view, setView] = useState<View>(initialView);
  const [step, setStep] = useState(1);
  const [replay, setReplay] = useState(0);
  const voices = useFakeConversation(talk);
  const meter = <VoiceMeter magician={voices.magician} visitor={voices.visitor} />;

  const cards = spreadFor(step, count);
  const frozen: CSSProperties | undefined =
    freeze === null ? undefined : ({ '--freeze': `${freeze}ms` } as CSSProperties);

  if (view === 'deck') return <DeckSheet />;
  if (view === 'show') return <ShowRun from={from} auto={auto} controls={controls} meter={meter} />;
  const screen = SCREENS[view];
  if (screen) {
    return (
      <div className={freeze === null ? undefined : 'frozen'} style={frozen}>
        <StageView state={screen} meter={meter} onLeave={() => {}} />
      </div>
    );
  }

  return (
    <div className={freeze === null ? undefined : 'frozen'} style={frozen}>
      <StageFrame
        step={view === 'spread' || view === 'heard' ? step : null}
        meter={meter}
      >
        {view === 'spread' || view === 'heard' ? (
          <div className="relative h-full">
            <Spread step={step} cards={cards} />
            {view === 'heard' && <HeardMarker heard={answer} />}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center">
            <Reveal key={replay} code={REVEAL_CARD} />
          </div>
        )}
      </StageFrame>
      {controls && (
        <nav className="fixed bottom-5 left-5 z-30 flex gap-4 text-[12px] text-[var(--chalk-faint)]">
          <BenchButton onClick={() => { setView('spread'); setStep((s) => s + 1); }}>Next spread</BenchButton>
          <BenchButton onClick={() => { setView('reveal'); setReplay((r) => r + 1); }}>Reveal</BenchButton>
        </nav>
      )}
    </div>
  );
}

function ShowRun({ from, auto, controls, meter }: { from: number; auto: number; controls: boolean; meter: ReactNode }) {
  const [at, setAt] = useState(Math.min(Math.max(0, from), SHOW.length - 1));
  useEffect(() => {
    if (!auto || at >= SHOW.length - 1) return;
    const id = setTimeout(() => setAt((i) => i + 1), auto);
    return () => clearTimeout(id);
  }, [at, auto]);
  const state = SHOW[at] ?? SHOW[0]!;
  return (
    <>
      <StageView state={state} meter={meter} onLeave={() => {}} onBegin={() => setAt(1)} />
      {controls && (
        <nav className="fixed bottom-5 right-5 z-30 flex gap-4 text-[12px] text-[var(--chalk-faint)]">
          <BenchButton onClick={() => setAt((i) => (i + 1) % SHOW.length)}>{`Next (${state.phase})`}</BenchButton>
        </nav>
      )}
    </>
  );
}

function BenchButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer underline-offset-4 transition-colors hover:text-chalk hover:underline focus-visible:text-chalk focus-visible:underline focus-visible:outline-none"
    >
      {children}
    </button>
  );
}

function spreadFor(step: number, count: number): string[] {
  const base = SPREADS[(step - 1) % SPREADS.length] ?? [];
  if (count <= base.length) return base.slice(0, count);
  const extra = DECK.map(cardCode).filter((c) => !base.includes(c));
  return [...base, ...extra.slice(0, count - base.length)];
}

/**
 * A fake conversation for the voice strip: the magician talks in phrases, then the visitor
 * answers briefly, then a pause, over and over.
 */
function useFakeConversation(running: boolean): { magician: number; visitor: number } {
  const [voices, setVoices] = useState({ magician: 0, visitor: 0 });
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    const id = setInterval(() => {
      const t = (performance.now() - start) / 1000;
      const cycle = t % 6;
      // Syllables: a rough, uneven pulse, like speech, never a clean sine.
      const syllable = (a: number, b: number) =>
        Math.max(0.08, Math.abs(Math.sin(t * a)) ** 1.6 * (0.55 + 0.45 * Math.abs(Math.sin(t * b + 1.3))));
      // Magician from 0 to 3.4 s, in two phrases; the visitor from 3.9 to 4.8 s; then quiet.
      const phrase = cycle < 3.4 ? Math.max(0, Math.sin((cycle / 3.4) * Math.PI * 2 - 0.3)) ** 0.4 * 0.8 + 0.2 : 0;
      const magician = cycle < 3.4 ? phrase * syllable(11.3, 2.9) : 0;
      const visitor = cycle > 3.9 && cycle < 4.8 ? Math.sin(((cycle - 3.9) / 0.9) * Math.PI) ** 0.5 * syllable(13.1, 3.7) * 0.8 : 0;
      setVoices({ magician, visitor });
    }, 50);
    return () => clearInterval(id);
  }, [running]);
  return voices;
}

function DeckSheet() {
  const codes = DECK.map(cardCode);
  return (
    <main className="stage min-h-dvh p-8">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-5">
        {codes.map((code) => (
          <div key={code} className="card-body w-fit" style={{ '--w': '112px' } as CSSProperties}>
            <CardFace code={code} size={112} />
          </div>
        ))}
        <div className="card-body w-fit" style={{ '--w': '112px' } as CSSProperties}>
          <CardFace code="AS" size={112} faceDown />
        </div>
      </div>
    </main>
  );
}
