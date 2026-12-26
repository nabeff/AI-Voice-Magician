import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REVEAL_NAME_AT, Reveal } from '@/components/reveal';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Reveal', () => {
  it('mounts an empty live region and fills it with the card name once the card has turned', () => {
    render(<Reveal code="QH" size={200} />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('');

    act(() => vi.advanceTimersByTime(REVEAL_NAME_AT));
    expect(status.textContent).toBe('Queen of Hearts');
  });

  it('says the name in one place only: the card art is hidden from screen readers', () => {
    render(<Reveal code="QH" size={200} />);
    act(() => vi.advanceTimersByTime(REVEAL_NAME_AT));
    expect(screen.queryByRole('img', { name: 'Queen of Hearts' })).toBeNull();
    expect(screen.getAllByText('Queen of Hearts')).toHaveLength(1);
  });

  it('survives an unknown code: shows the back and stays silent', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<Reveal code="1X" size={200} />);
    act(() => vi.advanceTimersByTime(REVEAL_NAME_AT));
    expect(screen.getByRole('status').textContent).toBe('');
    warn.mockRestore();
  });
});
