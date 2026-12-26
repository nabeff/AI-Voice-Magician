import { describe, expect, it } from 'vitest';
import { stageReducer, type StageState } from '@/lib/stage-state';

describe('stageReducer', () => {
  it('idle -> connecting -> greeting', () => {
    const s = stageReducer({ phase: 'idle' }, { type: 'begin' });
    expect(s.phase).toBe('connecting');
    expect(stageReducer(s, { type: 'connected' }).phase).toBe('greeting');
  });

  it('a spread event shows that spread', () =>
    expect(
      stageReducer(
        { phase: 'greeting' },
        { type: 'event', event: { type: 'spread', step: 3, kind: 'main', cards: ['QH'] } },
      ),
    ).toEqual({ phase: 'spread', step: 3, cards: ['QH'] }));

  it('a heard event marks the answer on the spread it was about, and a new spread clears it', () => {
    const spread: StageState = { phase: 'spread', step: 3, cards: ['QH'] };
    const heard = stageReducer(spread, { type: 'event', event: { type: 'heard', step: 3, inSpread: false } });
    expect(heard).toEqual({ ...spread, heard: false });
    const next = stageReducer(heard, { type: 'event', event: { type: 'spread', step: 4, kind: 'main', cards: ['AS'] } });
    expect(next).toEqual({ phase: 'spread', step: 4, cards: ['AS'] });
  });

  it('a heard event for another spread, or with no spread on the table, changes nothing', () => {
    const spread: StageState = { phase: 'spread', step: 3, cards: ['QH'] };
    expect(stageReducer(spread, { type: 'event', event: { type: 'heard', step: 2, inSpread: true } })).toBe(spread);
    const greeting: StageState = { phase: 'greeting' };
    expect(stageReducer(greeting, { type: 'event', event: { type: 'heard', step: 1, inSpread: true } })).toBe(greeting);
  });

  it('a blocked microphone gives a retryable state', () => {
    const s = stageReducer({ phase: 'connecting' }, { type: 'mic-blocked' });
    expect(s.phase).toBe('mic-blocked');
    expect(stageReducer(s, { type: 'begin' }).phase).toBe('connecting');
  });

  it('a malformed event from the room is ignored', () => {
    const s = { phase: 'greeting' } as const;
    expect(stageReducer(s, { type: 'event', event: { type: 'nonsense' } as never })).toEqual(s);
  });

  it('disconnect after a reveal ends the show, before it shows an error', () => {
    expect(stageReducer({ phase: 'reveal', card: 'QH' }, { type: 'disconnected' }).phase).toBe('ended');
    expect(stageReducer({ phase: 'spread', step: 2, cards: [] }, { type: 'disconnected' }).phase).toBe('error');
  });

  it('a reveal event shows the card', () =>
    expect(
      stageReducer(
        { phase: 'spread', step: 7, cards: ['QH'] },
        { type: 'event', event: { type: 'reveal', card: 'QH', corrected: false } },
      ),
    ).toEqual({ phase: 'reveal', card: 'QH' }));

  it('fail and bow both take the bow, and a fresh spread after it deals again', () => {
    const spread: StageState = { phase: 'spread', step: 7, cards: ['QH'] };
    const failed = stageReducer(spread, { type: 'event', event: { type: 'fail' } });
    expect(failed).toEqual({ phase: 'bow' });
    expect(stageReducer(spread, { type: 'event', event: { type: 'bow' } })).toEqual({ phase: 'bow' });
    expect(
      stageReducer(failed, { type: 'event', event: { type: 'spread', step: 1, kind: 'main', cards: ['2C'] } }),
    ).toEqual({ phase: 'spread', step: 1, cards: ['2C'] });
    expect(stageReducer(failed, { type: 'disconnected' }).phase).toBe('ended');
  });

  it('room events are ignored when no show is running', () => {
    for (const s of [{ phase: 'idle' }, { phase: 'error', message: 'x' }, { phase: 'ended' }] as StageState[]) {
      expect(
        stageReducer(s, { type: 'event', event: { type: 'reveal', card: 'QH', corrected: false } }),
      ).toBe(s);
      expect(stageReducer(s, { type: 'disconnected' })).toBe(s);
    }
  });

  it('begin is ignored while a show is running, and retries from error or the end', () => {
    const live: StageState = { phase: 'spread', step: 1, cards: [] };
    expect(stageReducer(live, { type: 'begin' })).toBe(live);
    expect(stageReducer({ phase: 'error', message: 'x' }, { type: 'begin' }).phase).toBe('connecting');
    expect(stageReducer({ phase: 'ended' }, { type: 'begin' }).phase).toBe('connecting');
  });

  it('an error carries its message, and leaving ends the show', () => {
    expect(stageReducer({ phase: 'connecting' }, { type: 'error', message: 'Nope.' })).toEqual({
      phase: 'error',
      message: 'Nope.',
    });
    expect(stageReducer({ phase: 'greeting' }, { type: 'leave' }).phase).toBe('ended');
    expect(stageReducer({ phase: 'idle' }, { type: 'leave' }).phase).toBe('idle');
  });
});
