import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from '../src/timeout';

describe('withTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with the value when the promise settles in time', async () => {
    const result = withTimeout(Promise.resolve('visitor'), 90_000);
    await expect(result).resolves.toEqual({ ok: true, value: 'visitor' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resolves as timed out when the promise never settles', async () => {
    const result = withTimeout(new Promise<string>(() => {}), 90_000);
    await vi.advanceTimersByTimeAsync(89_999);
    let settled = false;
    void result.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({ ok: false });
  });

  it('passes a rejection through and clears the timer', async () => {
    const result = withTimeout(Promise.reject(new Error('room closed')), 90_000);
    await expect(result).rejects.toThrow('room closed');
    expect(vi.getTimerCount()).toBe(0);
  });
});
