import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { Stepper } from './stepper';

describe('Stepper', () => {
  it('is a named group showing the value', () => {
    render(<Stepper label="Ana points" value={7} min={0} onChange={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Ana points' })).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
  });

  it('increases and decreases by one', () => {
    const onChange = vi.fn();
    render(<Stepper label="Ana points" value={7} min={0} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }));
    expect(onChange).toHaveBeenLastCalledWith(8);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease' }));
    expect(onChange).toHaveBeenLastCalledWith(6);
  });

  it('never goes below min and says so', () => {
    const onChange = vi.fn();
    render(<Stepper label="Ana points" value={0} min={0} onChange={onChange} />);
    const dec = screen.getByRole('button', { name: 'Decrease' });
    expect(dec).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(dec);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps focus on the decrease button when it reaches min', () => {
    render(<Stepper label="Ana points" value={0} min={0} onChange={vi.fn()} />);
    const dec = screen.getByRole('button', { name: 'Decrease' });
    dec.focus();
    expect(dec).toHaveFocus();
    expect(dec).not.toBeDisabled();
  });

  it('increase is enabled at min', () => {
    render(<Stepper label="Ana points" value={0} min={0} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Increase' })).not.toHaveAttribute('aria-disabled');
  });
});
