import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import '../i18n';
import { ErrorBoundary } from './error-boundary';

/** An error like the core's `StorageError`: a named error with a `STORAGE_*` code. */
class FakeStorageError extends Error {
  override readonly name = 'StorageError';
  constructor(readonly code: string) {
    super(code);
  }
}

const state = { failing: true };
const rendered = vi.fn();

function Child({ error }: { error: unknown }) {
  rendered();
  if (state.failing) throw error;
  return <p>child content</p>;
}

let quiet: MockInstance<typeof console.error>;
beforeEach(() => {
  state.failing = true;
  rendered.mockClear();
  // React logs every error a boundary catches; the spec checks what the user sees instead.
  quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  quiet.mockRestore();
});

describe('ErrorBoundary', () => {
  it('renders its children while nothing throws', () => {
    state.failing = false;
    render(
      <ErrorBoundary>
        <Child error={new Error('x')} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('child content')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a storage failure reads as one, with its code', () => {
    render(
      <ErrorBoundary>
        <Child error={new FakeStorageError('STORAGE_UNAVAILABLE')} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This device could not read or save its data (STORAGE_UNAVAILABLE)',
    );
  });

  it('any other error is shown with its message', () => {
    render(
      <ErrorBoundary>
        <Child error={new Error('match m1 is not at its start')} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Something went wrong: match m1 is not at its start',
    );
  });

  it('a thrown non-error is shown as text', () => {
    render(
      <ErrorBoundary>
        <Child error="plain text" />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong: plain text');
  });

  it('Try again mounts the children afresh', () => {
    render(
      <ErrorBoundary>
        <Child error={new Error('once')} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    state.failing = false;
    const before = rendered.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('child content')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rendered.mock.calls.length).toBeGreaterThan(before);
  });
});
