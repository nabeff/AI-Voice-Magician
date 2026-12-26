'use client';

import { DECK, cardCode } from '@magician/trick';
import { useEffect, useState, type CSSProperties } from 'react';
import { CardFace } from '@/components/card-face';
import { Reveal } from '@/components/reveal';
import { Spread } from '@/components/spread';
import { Stage } from '@/components/stage';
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

export type View = 'spread' | 'reveal' | 'deck';

interface BenchProps {
  view: View;
  /** Pauses every animation this many milliseconds in, for still frames. */
  freeze: number | null;
  count: number;
  controls: boolean;
}

export function Bench({ view: initialView, freeze, count, controls }: BenchProps) {
  const [view, setView] = useState<View>(initialView);
  const [step, setStep] = useState(1);
  const [replay, setReplay] = useState(0);
  const level = useFakeLevel(freeze === null);
  const [cardSize, setCardSize] = useState<number | null>(null);
  useEffect(() => setCardSize(revealSize()), []);

  const cards = spreadFor(step, count);
  const frozen: CSSProperties | undefined =
    freeze === null ? undefined : ({ '--freeze': `${freeze}ms` } as CSSProperties);

  if (view === 'deck') return <DeckSheet />;

  return (
    <div className={freeze === null ? undefined : 'frozen'} style={frozen}>
      <Stage
        step={view === 'spread' ? step : null}
        meter={<VoiceMeter level={freeze === null ? level : 0.55} />}
      >
        {view === 'spread' ? (
          <Spread step={step} cards={cards} />
        ) : (
          <div className="flex h-full items-center justify-center">
            {cardSize && <Reveal key={replay} code={REVEAL_CARD} size={cardSize} />}
          </div>
        )}
      </Stage>
      {controls && (
        <nav className="fixed bottom-5 left-5 z-30 flex gap-4 text-[12px] text-[var(--chalk-faint)]">
          <BenchButton onClick={() => { setView('spread'); setStep((s) => s + 1); }}>Next spread</BenchButton>
          <BenchButton onClick={() => { setView('reveal'); setReplay((r) => r + 1); }}>Reveal</BenchButton>
        </nav>
      )}
    </div>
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

function revealSize(): number {
  return Math.round(Math.min(280, window.innerHeight * 0.36, window.innerWidth * 0.56));
}

/** Speech shaped fake level: phrases and pauses. */
function useFakeLevel(running: boolean): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    const id = setInterval(() => {
      const t = (performance.now() - start) / 1000;
      const phrase = Math.max(0, Math.sin(t * 0.9)) ** 0.6;
      const syllable = 0.55 + 0.45 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1));
      setLevel(phrase * syllable);
    }, 60);
    return () => clearInterval(id);
  }, [running]);
  return level;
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
