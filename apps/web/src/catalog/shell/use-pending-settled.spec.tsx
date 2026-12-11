import { act, render, screen } from '@testing-library/react';
import { useEffect, useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { usePendingSettled } from './use-pending-settled';

let finish: () => void = () => undefined;

function Page({ pending }: { pending: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(pending);
  useEffect(() => {
    finish = () => setLoading(false);
  });
  const settled = usePendingSettled(ref);
  return (
    <div ref={ref}>
      {loading && <div data-catalog-pending />}
      <output>{settled ? 'settled' : 'waiting'}</output>
    </div>
  );
}

describe('usePendingSettled', () => {
  it('is settled at once when nothing is pending', () => {
    render(<Page pending={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('settled');
  });

  it('waits until the last pending box is gone', async () => {
    render(<Page pending />);
    expect(screen.getByRole('status')).toHaveTextContent('waiting');
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent('settled');
  });
});
