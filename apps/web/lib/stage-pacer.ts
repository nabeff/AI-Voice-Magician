import type { StageEvent } from '@magician/contracts';

/** How long the answer the magician heard stays on the spread before the table moves on. */
export const HEARD_BEAT_MS = 800;

export interface Pacer {
  push(event: StageEvent): void;
  dispose(): void;
}

/**
 * Passes stage events on in order, but holds whatever follows a heard answer for a beat, so
 * the visitor sees the Yes or No on the spread before it gathers. The magician sends the answer
 * and the next spread together, so the stage keeps the time.
 */
export function createPacer(dispatch: (event: StageEvent) => void, beat = HEARD_BEAT_MS): Pacer {
  const held: StageEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pass = (event: StageEvent) => {
    dispatch(event);
    if (event.type === 'heard') timer = setTimeout(release, beat);
  };
  const release = () => {
    timer = undefined;
    while (held.length > 0 && timer === undefined) pass(held.shift()!);
  };

  return {
    push(event) {
      if (timer !== undefined) held.push(event);
      else pass(event);
    },
    dispose() {
      clearTimeout(timer);
      timer = undefined;
      held.length = 0;
    },
  };
}
