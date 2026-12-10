import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './switch';

describe('Switch', () => {
  it('is a named switch reflecting checked', () => {
    render(<Switch label="Sound" checked onChange={vi.fn()} />);
    expect(screen.getByRole('switch', { name: 'Sound' })).toBeChecked();
  });

  it('click toggles to the opposite value', () => {
    const onChange = vi.fn();
    render(<Switch label="Sound" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Sound' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Space and Enter toggle (native button activation)', () => {
    const onChange = vi.fn();
    render(<Switch label="Sound" checked onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Sound' });
    // jsdom does not synthesise click from keys; a native button does it in browsers. Assert it is one.
    expect(sw.tagName).toBe('BUTTON');
    expect(sw).toHaveAttribute('type', 'button');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('disabled does not toggle', () => {
    const onChange = vi.fn();
    render(<Switch label="Sound" checked={false} disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Sound' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
