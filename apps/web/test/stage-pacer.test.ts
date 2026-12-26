import type { StageEvent } from '@magician/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEARD_BEAT_MS, createPacer } from '@/lib/stage-pacer';

const spread = (step: number): StageEvent => ({ type: 'spread', step, kind: 'main', cards: ['AS'] });
const heard = (step: number, inSpread = true): StageEvent => ({ type: 'heard', step, inSpread });

let seen: StageEvent[];
beforeEach(() => {
  vi.useFakeTimers();
  seen = [];
});
afterEach(() => vi.useRealTimers());

describe('createPacer', () => {
  it('passes events straight through when nothing was heard', () => {
    const pacer = createPacer((e) => seen.push(e));
    pacer.push(spread(1));
    pacer.push({ type: 'bow' });
    expect(seen).toEqual([spread(1), { type: 'bow' }]);
  });

  it('holds whatever follows a heard answer for a beat, so the visitor sees what was heard', () => {
    const pacer = createPacer((e) => seen.push(e));
    pacer.push(heard(1));
    pacer.push(spread(2));
    expect(seen).toEqual([heard(1)]);
    vi.advanceTimersByTime(HEARD_BEAT_MS - 1);
    expect(seen).toEqual([heard(1)]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual([heard(1), spread(2)]);
  });

  it('keeps the order, and every heard answer gets its own beat', () => {
    const pacer = createPacer((e) => seen.push(e));
    pacer.push(heard(1));
    pacer.push(spread(2));
    pacer.push(heard(2, false));
    pacer.push(spread(3));
    vi.advanceTimersByTime(HEARD_BEAT_MS);
    expect(seen).toEqual([heard(1), spread(2), heard(2, false)]);
    vi.advanceTimersByTime(HEARD_BEAT_MS);
    expect(seen).toEqual([heard(1), spread(2), heard(2, false), spread(3)]);
  });

  it('drops what it holds once disposed', () => {
    const pacer = createPacer((e) => seen.push(e));
    pacer.push(heard(1));
    pacer.push(spread(2));
    pacer.dispose();
    vi.advanceTimersByTime(HEARD_BEAT_MS * 2);
    expect(seen).toEqual([heard(1)]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
