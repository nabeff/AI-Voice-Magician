'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CardFace } from './card-face';
import { layoutFan, type Placed } from '@/lib/fan';
import { jitter } from '@/lib/noise';
import { useSize } from '@/lib/use-size';

interface SpreadProps {
  step: number;
  cards: string[];
}

interface Deal {
  /** Counts deals, so a new deal of the same step still gets fresh cards and motion. */
  id: number;
  step: number;
  cards: string[];
  /** Fixed when the deal starts, so it never shifts mid motion. */
  delay: number;
}

const STAGGER = 26;
const COLLECT_STAGGER = 6;
const COLLECT_TIME = 340;

/** Fans the cards across the table and deals them in, one after another, on every new deal. */
export function Spread({ step, cards }: SpreadProps) {
  const [ref, size] = useSize<HTMLDivElement>();
  const [current, setCurrent] = useState<Deal>({ id: 0, step, cards, delay: 0 });
  const [leaving, setLeaving] = useState<Deal | null>(null);

  // A new step, or new cards for the same step, gathers the old spread back to the pile and
  // deals the new one. Cards compare by their codes, so a fresh array of the same cards is no deal.
  if (current.step !== step || current.cards.join(',') !== cards.join(',')) {
    setLeaving(current);
    setCurrent({ id: current.id + 1, step, cards, delay: COLLECT_TIME * 0.7 });
  }

  useEffect(() => {
    if (!leaving) return;
    const done = setTimeout(
      () => setLeaving(null),
      COLLECT_TIME + leaving.cards.length * COLLECT_STAGGER,
    );
    return () => clearTimeout(done);
  }, [leaving]);

  return (
    <div
      ref={ref}
      className="relative h-full w-full"
      role={cards.length > 0 ? 'group' : undefined}
      aria-label={cards.length > 0 ? `Spread ${step}` : undefined}
    >
      {size && leaving && (
        <Layer key={`out-${leaving.id}`} deal={leaving} width={size.width} height={size.height} mode="collect" />
      )}
      {size && (
        <Layer
          key={`in-${current.id}`}
          deal={current}
          width={size.width}
          height={size.height}
          mode="deal"
        />
      )}
    </div>
  );
}

interface LayerProps {
  deal: Deal;
  width: number;
  height: number;
  mode: 'deal' | 'collect';
}

function Layer({ deal, width, height, mode }: LayerProps) {
  const fan = useMemo(() => layoutFan(deal.cards, width, height), [deal.cards, width, height]);
  const count = fan.cards.length;
  return (
    <div className="absolute inset-0" aria-hidden={mode === 'collect'}>
      {fan.cards.map((card) => (
        <SpreadCard
          key={card.code}
          card={card}
          width={fan.cardWidth}
          mode={mode}
          delay={
            mode === 'deal'
              ? deal.delay + card.order * STAGGER
              : (count - 1 - card.order) * COLLECT_STAGGER
          }
        />
      ))}
    </div>
  );
}

function SpreadCard({
  card,
  width,
  mode,
  delay,
}: {
  card: Placed;
  width: number;
  mode: 'deal' | 'collect';
  delay: number;
}) {
  const height = (width * 88) / 63;
  // The pile sits at the centre of the table. Express that point in the card's own turned frame.
  const a = (-card.rotate * Math.PI) / 180;
  const px = -card.x + jitter(card.code, 'px') * 3;
  const py = -card.y + jitter(card.code, 'py') * 3;
  const fromX = px * Math.cos(a) - py * Math.sin(a);
  const fromY = px * Math.sin(a) + py * Math.cos(a);
  const slot: CSSProperties = {
    transform: `translate(${card.x - width / 2}px, ${card.y - height / 2}px) rotate(${card.rotate}deg)`,
    zIndex: card.order,
  };
  const motion = {
    '--from-x': `${fromX}px`,
    '--from-y': `${fromY}px`,
    '--from-r': `${-card.rotate + jitter(card.code, 'pr') * 4}deg`,
    '--delay': `${delay}ms`,
    '--w': `${width}px`,
  } as CSSProperties;
  return (
    <div className="spread-card" style={slot}>
      <div className={mode === 'deal' ? 'spread-deal' : 'spread-collect'} style={motion}>
        <div className="card-body">
          <CardFace code={card.code} size={width} />
        </div>
      </div>
    </div>
  );
}
