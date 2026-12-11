import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { InlineError } from './inline-error';

describe('InlineError', () => {
  it('is announced as an alert with the message', () => {
    render(<InlineError message="Could not load" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
  });

  it('has no retry button without onRetry', () => {
    render(<InlineError message="Could not load" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('retries on click', () => {
    const onRetry = vi.fn();
    render(<InlineError message="Could not load" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
