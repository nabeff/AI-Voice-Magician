import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StageView } from '@/components/stage';
import { VoiceMeter } from '@/components/voice-meter';

// jsdom has no ResizeObserver; the spread only needs one to exist.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

describe('StageView', () => {
  it('idle shows the deck and one Begin control', () => {
    const onBegin = vi.fn();
    render(<StageView state={{ phase: 'idle' }} onBegin={onBegin} />);
    expect(screen.getByRole('img', { name: 'A deck of cards, face down' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    expect(onBegin).toHaveBeenCalledOnce();
  });

  it('an error says what happened and offers to try again', () => {
    const onBegin = vi.fn();
    render(<StageView state={{ phase: 'error', message: 'The magician could not be reached.' }} onBegin={onBegin} />);
    expect(screen.getByRole('status').textContent).toBe('The magician could not be reached.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onBegin).toHaveBeenCalledOnce();
  });

  it('a blocked microphone asks for it in one line', () => {
    render(<StageView state={{ phase: 'mic-blocked' }} />);
    expect(screen.getByRole('status').textContent).toBe('Allow the microphone so the magician can hear you.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('offers to leave the table only once seated', () => {
    const { rerender } = render(<StageView state={{ phase: 'connecting' }} onLeave={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Leave the table' })).toBeNull();
    rerender(<StageView state={{ phase: 'greeting' }} onLeave={() => {}} />);
    expect(screen.getByRole('button', { name: 'Leave the table' })).toBeTruthy();
  });
});

describe('VoiceMeter', () => {
  it('treats a level that is not a number as silence', () => {
    render(<VoiceMeter level={Number.NaN} />);
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('0');
  });
});
