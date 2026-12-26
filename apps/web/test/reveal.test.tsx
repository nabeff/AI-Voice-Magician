import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REVEAL_MS, REVEAL_NAME_AT, Reveal } from '@/components/reveal';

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

  it('names the card the moment its face lands, from the timings the stylesheet uses', () => {
    const { container } = render(<Reveal code="QH" size={200} />);
    const figure = container.querySelector('figure')!;
    expect(figure.style.getPropertyValue('--reveal-ms')).toBe(`${REVEAL_MS}ms`);
    expect(figure.style.getPropertyValue('--name-at')).toBe(`${REVEAL_NAME_AT}ms`);
    expect(REVEAL_NAME_AT).toBeLessThan(REVEAL_MS);
    act(() => vi.advanceTimersByTime(REVEAL_NAME_AT - 1));
    expect(screen.getByRole('status').textContent).toBe('');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('status').textContent).toBe('Queen of Hearts');
  });

  it('the stylesheet takes the turn and the caption timing from the component, not its own numbers', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const caption = css.slice(css.indexOf('.reveal-caption {'), css.indexOf('}', css.indexOf('.reveal-caption {')));
    expect(caption).toContain('var(--name-at)');
    for (const name of ['reveal-travel', 'reveal-flip', 'reveal-shadow', 'reveal-sheen']) {
      expect(css).toMatch(new RegExp(`animation: ${name} var\\(--reveal-ms\\)`));
    }
  });
});
