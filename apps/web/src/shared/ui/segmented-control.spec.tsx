import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from './segmented-control';

const OPTIONS = [
  { value: 'bo3', label: 'Best of 3' },
  { value: 'bo5', label: 'Best of 5' },
  { value: 'bo7', label: 'Best of 7' },
] as const;

function setup(value: 'bo3' | 'bo5' | 'bo7' = 'bo5') {
  const onChange = vi.fn();
  render(<SegmentedControl label="Format" options={OPTIONS} value={value} onChange={onChange} />);
  return onChange;
}

describe('SegmentedControl', () => {
  it('is a named radiogroup of radios with the value checked', () => {
    setup();
    expect(screen.getByRole('radiogroup', { name: 'Format' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Best of 5' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Best of 3' })).not.toBeChecked();
  });

  it('has a roving tabindex: only the checked radio is a tab stop', () => {
    setup();
    expect(screen.getByRole('radio', { name: 'Best of 5' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Best of 3' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('radio', { name: 'Best of 7' })).toHaveAttribute('tabindex', '-1');
  });

  it('click selects', () => {
    const onChange = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Best of 7' }));
    expect(onChange).toHaveBeenCalledWith('bo7');
  });

  it('arrow right moves, selects and focuses the next radio', () => {
    const onChange = setup('bo5');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Best of 5' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('bo7');
    expect(screen.getByRole('radio', { name: 'Best of 7' })).toHaveFocus();
  });

  it('arrow down behaves like right, arrow up like left', () => {
    const onChange = setup('bo5');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Best of 5' }), { key: 'ArrowDown' });
    expect(onChange).toHaveBeenLastCalledWith('bo7');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Best of 5' }), { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith('bo3');
  });

  it('wraps at both ends', () => {
    const onChange = setup('bo7');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Best of 7' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('bo3');
    expect(screen.getByRole('radio', { name: 'Best of 3' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Best of 3' }), { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('bo7');
  });

  it('ignores other keys', () => {
    const onChange = setup();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Best of 5' }), { key: 'a' });
    expect(onChange).not.toHaveBeenCalled();
  });
});
