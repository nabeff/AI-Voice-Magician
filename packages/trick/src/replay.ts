import { DECK, cardCode } from './cards';
import { type SpreadKind, answer, startShow } from './engine';

export interface HonestAnswer {
  step: number;
  kind: SpreadKind;
  inSpread: boolean;
}

/** The answers a visitor holding `card` gives in the show with this seed, one per spread. */
export function honestAnswers(seed: number, card: string): HonestAnswer[] {
  let { state, next } = startShow(seed);
  const out: HonestAnswer[] = [];
  while (next.type === 'spread') {
    const inSpread = next.spread.cards.some((c) => cardCode(c) === card);
    out.push({ step: next.spread.step, kind: next.spread.kind, inSpread });
    ({ state, next } = answer(state, inSpread));
  }
  return out;
}

export interface Candidate {
  card: string;
  /** How many recorded answers differ from this card's honest ones. */
  distance: number;
  /** The spreads, counted from 1, where they differ. */
  wrongSteps: number[];
}

/**
 * Every card ranked by how well it explains the recorded answers of the main spreads: the
 * card the visitor most likely held comes first. A spread's cards never depend on earlier
 * answers, so each card's honest answers can be laid next to the recorded ones.
 */
export function closestCards(seed: number, recorded: readonly boolean[]): Candidate[] {
  return DECK.map((c) => {
    const card = cardCode(c);
    const honest = honestAnswers(seed, card);
    const wrongSteps = recorded.flatMap((yes, i) => (honest[i] && honest[i].inSpread !== yes ? [i + 1] : []));
    return { card, distance: wrongSteps.length, wrongSteps };
  }).sort((a, b) => a.distance - b.distance);
}
