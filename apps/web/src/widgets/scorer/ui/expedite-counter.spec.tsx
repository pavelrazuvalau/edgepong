import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../../../shared/i18n';
import { ExpediteCounter } from './expedite-counter';

const returnButton = () => screen.getByRole('button', { name: 'Return by Bob' });

describe('ExpediteCounter', () => {
  it('counts the receiver’s returns and awards the point on the 13th, then starts again', () => {
    const onThirteen = vi.fn();
    render(<ExpediteCounter receiverName="Bob" resetKey="0" onThirteen={onThirteen} />);
    expect(screen.getByRole('status')).toHaveTextContent('0 of 13');
    for (let i = 0; i < 12; i += 1) fireEvent.click(returnButton());
    expect(screen.getByRole('status')).toHaveTextContent('12 of 13');
    expect(onThirteen).not.toHaveBeenCalled();
    fireEvent.click(returnButton());
    expect(onThirteen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('0 of 13');
  });

  it('starts again when the rally ends (resetKey changes) and on Reset', () => {
    const { rerender } = render(
      <ExpediteCounter receiverName="Bob" resetKey="0" onThirteen={() => undefined} />,
    );
    fireEvent.click(returnButton());
    fireEvent.click(returnButton());
    expect(screen.getByRole('status')).toHaveTextContent('2 of 13');
    rerender(<ExpediteCounter receiverName="Bob" resetKey="1" onThirteen={() => undefined} />);
    expect(screen.getByRole('status')).toHaveTextContent('0 of 13');
    fireEvent.click(returnButton());
    fireEvent.click(screen.getByRole('button', { name: 'Reset returns' }));
    expect(screen.getByRole('status')).toHaveTextContent('0 of 13');
  });
});
