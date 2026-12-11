import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from './text-field';

describe('TextField', () => {
  it('has a textbox named by its label', () => {
    render(<TextField label="Player name" value="" onChange={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Player name' })).toBeInTheDocument();
  });

  it('reports typed text', () => {
    const onChange = vi.fn();
    render(<TextField label="Player name" value="" onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Player name' }), {
      target: { value: 'Ana' },
    });
    expect(onChange).toHaveBeenCalledWith('Ana');
  });

  it('shows an error and marks the field invalid', () => {
    render(<TextField label="Player name" value="" onChange={vi.fn()} error="Name is required" />);
    const input = screen.getByRole('textbox', { name: 'Player name' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Name is required');
  });

  it('passes native attributes such as disabled', () => {
    render(<TextField label="Player name" value="" onChange={vi.fn()} disabled />);
    expect(screen.getByRole('textbox', { name: 'Player name' })).toBeDisabled();
  });
});
