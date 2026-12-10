import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button';

describe('Button', () => {
  it('renders a named button that fires onClick', () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" onClick={onClick}>
        Start match
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start match' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a non-submitting button unless told otherwise', () => {
    render(<Button variant="quiet">Cancel</Button>);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute('type', 'button');
  });

  it('busy sets aria-busy, ignores clicks and stays focusable', () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" busy onClick={onClick}>
        Confirm
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Confirm' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled();
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('busy does not submit the surrounding form', () => {
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button variant="primary" type="submit" busy>
          Save
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('not busy has no aria-busy', () => {
    render(<Button variant="secondary">Back</Button>);
    expect(screen.getByRole('button', { name: 'Back' })).not.toHaveAttribute('aria-busy');
  });

  it('disabled ignores clicks', () => {
    const onClick = vi.fn();
    render(
      <Button variant="secondary" disabled onClick={onClick}>
        Back
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  });
});
