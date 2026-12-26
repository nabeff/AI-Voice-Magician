import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardFace } from '@/components/card-face';

afterEach(cleanup);

describe('CardFace', () => {
  it('shows the back for an unknown code instead of throwing, and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(
      <>
        <CardFace code="ZZ" />
        <CardFace code="ZZ" />
      </>,
    );
    expect(screen.getAllByRole('img', { name: 'A face down card' })).toHaveLength(2);
    expect(container.querySelectorAll('pattern[id^="lattice-"]')).toHaveLength(2);
    expect(container.querySelector('text')).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('"ZZ"');
    warn.mockRestore();
  });

  it('shows the face for a real code', () => {
    render(<CardFace code="QH" />);
    expect(screen.getByRole('img', { name: 'Queen of Hearts' })).toBeTruthy();
  });
});
