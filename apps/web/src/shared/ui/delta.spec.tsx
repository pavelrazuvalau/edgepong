import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import { Delta } from './delta';

describe('Delta', () => {
  it('shows a glyph and the amount for a gain', () => {
    render(<Delta value={12} surface="page" />);
    const el = screen.getByLabelText('up 12');
    expect(el).toHaveTextContent('▲12');
    expect(el).toHaveClass('text-up');
  });

  it('shows a glyph and the amount for a loss', () => {
    render(<Delta value={-8} surface="page" />);
    const el = screen.getByLabelText('down 8');
    expect(el).toHaveTextContent('▼8');
    expect(el).toHaveClass('text-down');
  });

  it('shows 0 without a glyph or colour signal', () => {
    render(<Delta value={0} surface="page" />);
    const el = screen.getByLabelText('no change');
    expect(el).toHaveTextContent(/^0$/);
  });

  it('uses the dark-surface colours on the table', () => {
    render(<Delta value={3} surface="table" />);
    expect(screen.getByLabelText('up 3')).toHaveClass('text-up-dark');
    render(<Delta value={-3} surface="table" />);
    expect(screen.getByLabelText('down 3')).toHaveClass('text-down-dark');
  });

  it('keeps three-digit values', () => {
    render(<Delta value={-123} surface="page" />);
    expect(screen.getByLabelText('down 123')).toHaveTextContent('▼123');
  });
});
