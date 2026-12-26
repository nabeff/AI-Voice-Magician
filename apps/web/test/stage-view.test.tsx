import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StageView } from '@/components/stage';
import { STRIP_MID, VoiceMeter, barsPath, pushColumn, type Column } from '@/components/voice-meter';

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
    render(<VoiceMeter magician={Number.NaN} visitor={Number.NaN} />);
    for (const meter of screen.getAllByRole('meter')) expect(meter.getAttribute('aria-valuenow')).toBe('0');
  });

  it('shows both voices, named, with their own levels', () => {
    render(<VoiceMeter magician={0.5} visitor={0.25} />);
    expect(screen.getByRole('group', { name: 'Voices' })).toBeTruthy();
    expect(screen.getByRole('meter', { name: "The magician's voice" }).getAttribute('aria-valuenow')).toBe('0.5');
    expect(screen.getByRole('meter', { name: 'Your voice' }).getAttribute('aria-valuenow')).toBe('0.25');
    expect(screen.getByText('Magician')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
  });
});

describe('the conversation strip', () => {
  it('keeps the newest columns, newest last', () => {
    let history: Column[] = [];
    for (let i = 0; i < 5; i++) history = pushColumn(history, { magician: i / 10, visitor: 0 }, 3);
    expect(history.map((c) => c.magician)).toEqual([0.2, 0.3, 0.4]);
  });

  it('draws nothing for silence, the magician above the line and the visitor below it', () => {
    expect(barsPath([{ magician: 0, visitor: 0 }], 'magician', 0)).toBe('');
    const up = barsPath([{ magician: 1, visitor: 0 }], 'magician', 0);
    const down = barsPath([{ magician: 0, visitor: 1 }], 'visitor', 0);
    // Each bar is M x from V to: where the bar ends tells the side.
    const end = (d: string) => Number(/V([\d.]+)/.exec(d)?.[1]);
    expect(end(up)).toBeLessThan(STRIP_MID);
    expect(end(down)).toBeGreaterThan(STRIP_MID);
    expect(barsPath([{ magician: 1, visitor: 0 }], 'visitor', 0)).toBe('');
  });
});
