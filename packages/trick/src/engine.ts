import { type Card, DECK } from './cards';
import { dataBits, parityBit } from './code';
import { createRng, shuffle } from './rng';

export type SpreadKind = 'main' | 'parity' | 'locate' | 'check';
export interface Spread {
  step: number; // counts from 1
  kind: SpreadKind;
  cards: Card[]; // display order
}
export interface ShowState {
  seed: number;
  order: number[]; // order[v] is the DECK index of secret value v
  answers: boolean[]; // answers given so far, in order
  status: 'asking' | 'revealed' | 'failed';
}
export type Next =
  | { type: 'spread'; spread: Spread }
  | { type: 'reveal'; card: Card; corrected: boolean }
  | { type: 'fail'; reason: 'inconsistent' };

const DATA_STEPS = 6;
const PARITY_STEP = DATA_STEPS + 1;

/** Cards (as DECK picks) whose secret value v satisfies the predicate. */
function cardsWhere(order: number[], pick: (v: number) => boolean): Card[] {
  const out: Card[] = [];
  order.forEach((deckIdx, v) => {
    if (pick(v)) out.push(DECK[deckIdx] as Card);
  });
  return out;
}

/** The spread the visitor sees next, derived only from the plain JSON state. */
export function currentSpread(state: ShowState): Spread {
  if (state.status !== 'asking') throw new Error('show is not asking');
  const step = state.answers.length + 1;
  // Steps 1..6 ask "is your card in here?" for data bit k; step 7 asks for the parity bit.
  const k = step - 1;
  const pick =
    step === PARITY_STEP ? (v: number) => parityBit(v) : (v: number) => dataBits(v)[k] === true;
  const cards = cardsWhere(state.order, pick);
  // Display order is shuffled so the layout never hints at the coding. Deterministic per step.
  const shown = shuffle(cards, createRng(state.seed * 31 + step));
  return { step, kind: step === PARITY_STEP ? 'parity' : 'main', cards: shown };
}

/** Rebuild v from the six data answers (bit k = answer k). */
function valueOf(answers: boolean[]): number {
  return answers.slice(0, DATA_STEPS).reduce((v, yes, k) => v | (yes ? 1 << k : 0), 0);
}

function nextFor(state: ShowState): { state: ShowState; next: Next } {
  if (state.answers.length < PARITY_STEP) {
    return { state, next: { type: 'spread', spread: currentSpread(state) } };
  }
  const v = valueOf(state.answers);
  // The parity answer must equal the XOR of the data answers. A v of 52..63 names no card.
  // Task 3 replaces this fail branch with recovery.
  if (v >= 52 || parityBit(v) !== state.answers[DATA_STEPS]) {
    const failed: ShowState = { ...state, status: 'failed' };
    return { state: failed, next: { type: 'fail', reason: 'inconsistent' } };
  }
  const revealed: ShowState = { ...state, status: 'revealed' };
  return {
    state: revealed,
    next: { type: 'reveal', card: DECK[state.order[v] as number] as Card, corrected: false },
  };
}

/** Begin a show. The seed fixes the secret order, so each show lays out its cards differently. */
export function startShow(seed: number): { state: ShowState; next: Next } {
  const order = shuffle(
    DECK.map((_, i) => i),
    createRng(seed),
  );
  return nextFor({ seed, order, answers: [], status: 'asking' });
}

/** Record whether the visitor's card was in the current spread. Pure: returns a new state. */
export function answer(state: ShowState, inSpread: boolean): { state: ShowState; next: Next } {
  if (state.status !== 'asking') throw new Error('show is not asking');
  return nextFor({ ...state, answers: [...state.answers, inSpread] });
}
