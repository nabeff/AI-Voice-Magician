import type { StageEvent } from '@magician/contracts';

export type StageState =
  | { phase: 'idle' }
  | { phase: 'connecting' }
  | { phase: 'mic-blocked' }
  | { phase: 'greeting' }
  /** heard: the answer the magician recorded for this spread, once there is one. */
  | { phase: 'spread'; step: number; cards: string[]; heard?: boolean }
  | { phase: 'reveal'; card: string }
  | { phase: 'bow' }
  | { phase: 'error'; message: string }
  | { phase: 'ended' };

export type StageAction =
  | { type: 'begin' }
  | { type: 'connected' }
  | { type: 'mic-blocked' }
  | { type: 'event'; event: StageEvent }
  | { type: 'error'; message: string }
  | { type: 'disconnected' }
  /** The visitor got up from the table. */
  | { type: 'leave' };

export const CONNECTION_LOST = 'The connection to the magician was lost.';

/** Phases with a room to talk to: room events only count here. */
const LIVE = new Set<StageState['phase']>(['connecting', 'greeting', 'spread', 'reveal', 'bow']);

export function isLive(state: StageState): boolean {
  return LIVE.has(state.phase);
}

export function stageReducer(state: StageState, action: StageAction): StageState {
  switch (action.type) {
    case 'begin':
      return isLive(state) ? state : { phase: 'connecting' };
    case 'connected':
      return state.phase === 'connecting' ? { phase: 'greeting' } : state;
    case 'mic-blocked':
      return { phase: 'mic-blocked' };
    case 'error':
      return { phase: 'error', message: action.message };
    case 'leave':
      return isLive(state) ? { phase: 'ended' } : state;
    case 'disconnected':
      if (state.phase === 'reveal' || state.phase === 'bow') return { phase: 'ended' };
      return isLive(state) ? { phase: 'error', message: CONNECTION_LOST } : state;
    case 'event':
      return isLive(state) ? onEvent(state, action.event) : state;
    default:
      return state;
  }
}

function onEvent(state: StageState, event: StageEvent): StageState {
  switch (event?.type) {
    case 'spread':
      return { phase: 'spread', step: event.step, cards: event.cards };
    case 'reveal':
      return { phase: 'reveal', card: event.card };
    case 'heard':
      return state.phase === 'spread' && state.step === event.step ? { ...state, heard: event.inSpread } : state;
    case 'fail':
    case 'bow':
      return { phase: 'bow' };
    default:
      // Anything unknown keeps the table as it is.
      return state;
  }
}
