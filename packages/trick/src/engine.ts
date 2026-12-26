import { type Card, DECK } from './cards';
import { LOCATE_SETS, dataBits, parityBit, xorTruth } from './code';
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
const LOCATE_FIRST = PARITY_STEP + 1; // steps 8..10
const CHECK_STEP = LOCATE_FIRST + LOCATE_SETS.length; // step 11

/** Spreads in a show where nothing needs correcting: the six data spreads and the parity spread. */
export const MAIN_SPREADS = PARITY_STEP;
/** Spreads in a show that needs the recovery spreads after the main run. */
export const ALL_SPREADS = CHECK_STEP;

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
  if (step > CHECK_STEP) throw new Error('show has no more spreads');
  let kind: SpreadKind = 'main';
  let pick = (v: number): boolean => dataBits(v)[step - 1] === true; // steps 1..6: data bit k
  if (step === PARITY_STEP) {
    kind = 'parity';
    pick = parityBit;
  } else if (step >= LOCATE_FIRST && step < CHECK_STEP) {
    kind = 'locate';
    const set = LOCATE_SETS[step - LOCATE_FIRST] as readonly number[];
    pick = (v) => xorTruth(v, set);
  } else if (step === CHECK_STEP) {
    kind = 'check';
    pick = (v) => LOCATE_SETS.reduce((acc, set) => acc !== xorTruth(v, set), false);
  }
  const cards = cardsWhere(state.order, pick);
  // Display order is shuffled so the layout never hints at the coding. Deterministic per step.
  const shown = shuffle(cards, createRng(state.seed * 31 + step));
  return { step, kind, cards: shown };
}

/** Rebuild v from the six data answers (bit k = answer k). */
function valueOf(answers: boolean[]): number {
  return answers.slice(0, DATA_STEPS).reduce((v, yes, k) => v | (yes ? 1 << k : 0), 0);
}

function fail(state: ShowState): { state: ShowState; next: Next } {
  return { state: { ...state, status: 'failed' }, next: { type: 'fail', reason: 'inconsistent' } };
}

function reveal(state: ShowState, v: number, corrected: boolean): { state: ShowState; next: Next } {
  return {
    state: { ...state, status: 'revealed' },
    next: { type: 'reveal', card: DECK[state.order[v] as number] as Card, corrected },
  };
}

/** After all 11 answers: find the one wrong answer among the first seven, or give up. */
function recover(state: ShowState): { state: ShowState; next: Next } {
  const a = state.answers;
  // Answer indices count from 0, steps from 1: step s is answer s - 1.
  const locate = a.slice(LOCATE_FIRST - 1, CHECK_STEP - 1);
  const check = a[CHECK_STEP - 1];
  // The check answer must equal the XOR of the three locate answers, else a slip hit recovery.
  if (check !== locate.reduce((acc, b) => acc !== b, false)) return fail(state);
  // Syndrome bit r: the locate answer against what the first seven say. It spells the wrong position + 1.
  const syndrome = LOCATE_SETS.reduce((s, set, r) => {
    const mine = set.reduce((acc, j) => acc !== a[j], false);
    return s | ((locate[r] !== mine ? 1 : 0) << r);
  }, 0);
  if (syndrome === 0) return fail(state);
  const fixed = a.slice(0, PARITY_STEP);
  fixed[syndrome - 1] = !fixed[syndrome - 1];
  const v = valueOf(fixed);
  // Flipping one answer always settles the parity, so only the range is left to check:
  // three slips can point at a value with no card.
  if (v >= DECK.length) return fail(state);
  return reveal(state, v, true);
}

function nextFor(state: ShowState): { state: ShowState; next: Next } {
  const n = state.answers.length;
  if (n === PARITY_STEP) {
    const v = valueOf(state.answers);
    // A parity mismatch means an odd number of slips in the seven, one if the visitor slipped at
    // most once (maybe in a high bit, so v may look like 52..63). Go to recovery. A pass with
    // v >= 52 needs two or more slips: give up.
    if (parityBit(v) !== state.answers[DATA_STEPS]) {
      return { state, next: { type: 'spread', spread: currentSpread(state) } };
    }
    return v >= DECK.length ? fail(state) : reveal(state, v, false);
  }
  if (n === CHECK_STEP) return recover(state);
  return { state, next: { type: 'spread', spread: currentSpread(state) } };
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
