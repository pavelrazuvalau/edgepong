import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { ListRow } from './list-row';

describe('ListRow', () => {
  it('truncates the title to one line and keeps the full text in the title attribute', () => {
    render(<ListRow title="A very long player name indeed" />);
    const title = screen.getByText('A very long player name indeed');
    expect(title).toHaveAttribute('title', 'A very long player name indeed');
    expect(title).toHaveClass('truncate');
  });

  it('renders meta, leading and trailing', () => {
    render(<ListRow title="Ana" meta="12 matches" leading={<i>L</i>} trailing={<b>T</b>} />);
    expect(screen.getByText('12 matches')).toBeInTheDocument();
    expect(screen.getByText('L')).toBeInTheDocument();
    expect(screen.getByText('T')).toBeInTheDocument();
  });

  it('is a button only when it has an onClick', () => {
    const onClick = vi.fn();
    const { rerender } = render(<ListRow title="Ana" />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<ListRow title="Ana" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
