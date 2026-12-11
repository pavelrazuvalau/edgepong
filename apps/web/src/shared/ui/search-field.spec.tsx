import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { SearchField } from './search-field';

describe('SearchField', () => {
  it('has a named searchbox and reports queries', () => {
    const onQuery = vi.fn();
    render(<SearchField onQuery={onQuery} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: 'ana' },
    });
    expect(onQuery).toHaveBeenCalledWith('ana');
  });

  it('autoFocus focuses the input', () => {
    render(<SearchField autoFocus onQuery={vi.fn()} />);
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('shows Clear search only with a query; clearing reports "" and refocuses', () => {
    const onQuery = vi.fn();
    render(<SearchField onQuery={onQuery} />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onQuery).toHaveBeenLastCalledWith('');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  });

  it('accepts a custom label', () => {
    render(<SearchField label="Find opponent" onQuery={vi.fn()} />);
    expect(screen.getByRole('searchbox', { name: 'Find opponent' })).toBeInTheDocument();
  });
});
