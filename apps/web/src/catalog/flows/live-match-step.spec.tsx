import { createAppCore, StorageError, type Ctx, type Store } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import type { PlayerId } from '@edgepong/domain';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { reducedMotion, resetMotionSpy } from '../../test-utils/motion-spy';

vi.mock(
  '../../shared/ui/motion/use-reduced-motion',
  async () => (await import('../../test-utils/motion-spy')).reducedMotionModule,
);

import { BO3 } from '../../test-utils/live-state';
import { CoreProvider, noopLogger, uuidV7Ids } from '../../shared/api/core';
import { seededRandom } from '../../shared/lib/random';
import { ErrorBoundary } from '../../shared/ui';
import { LiveMatchStep } from './live-match-step';

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

/** An in-memory store whose commits throw a `StorageError` while `failing` is on (the device's storage failed). */
function breakableStore(): { store: Store; fail: (on: boolean) => void } {
  const inner = createInMemoryStore();
  let failing = false;
  const store: Store = {
    ...inner,
    commit: (changes) =>
      failing
        ? Promise.reject(new StorageError('STORAGE_UNAVAILABLE', { reason: 'closed' }))
        : inner.commit(changes),
  };
  return { store, fail: (on) => (failing = on) };
}

/** Ann and Bob, a live best of three; the live step under an error boundary, as the catalog's FlowGate mounts it. */
async function liveStep() {
  const { store, fail } = breakableStore();
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(3), clock);
  const core = createAppCore({ store, clock, ids, logger: noopLogger });
  const me = must(
    await core.profile.setUp(BEFORE_PROFILE, {
      displayName: 'Ann',
      color: '#aa3344',
      initials: 'A',
    }),
  );
  const ctx: Ctx = { actor: me.actor as PlayerId };
  const bob = must(
    await core.players.create(ctx, { displayName: 'Bob', color: '#3355aa', initials: 'B' }),
  );
  const league = must(await core.leagues.create(ctx, { name: 'Office', defaultRules: BO3 }));
  must(await core.leagues.addMember(ctx, { leagueId: league.id, playerId: bob.id }));
  const match = must(
    await core.matches.start(ctx, {
      leagueId: league.id,
      a: me.actor,
      b: bob.id,
      rules: BO3,
      firstServer: 'A',
      leftSide: 'A',
    }),
  );
  render(
    <CoreProvider core={core} ctx={ctx} ids={ids}>
      <ErrorBoundary surface="table">
        <LiveMatchStep
          matchId={match.id}
          names={{ A: 'Ann', B: 'Bob' }}
          onPlayAgain={() => undefined}
          onBackToLeague={() => undefined}
        />
      </ErrorBoundary>
    </CoreProvider>,
  );
  await screen.findByRole('button', { name: 'Point to Ann' });
  const stored = async () => must(await core.matches.get(ctx, { matchId: match.id }));
  return { fail, stored };
}

/** Runs the save to its end on the fake clock (the loader's minimum, then the final frame). */
async function settle() {
  for (let i = 0; i < 20; i += 1) await act(() => vi.advanceTimersByTimeAsync(100));
}

let quiet: MockInstance<typeof console.error>;
beforeEach(() => {
  reducedMotion.value = true; // the summary opens at its decision
  quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  quiet.mockRestore();
  resetMotionSpy();
});

describe('LiveMatchStep under an error boundary', () => {
  it('a storage failure on Confirm shows the summary’s own failure state, once; the page stays', async () => {
    const reported: unknown[] = [];
    const listener = (event: ErrorEvent) => {
      event.preventDefault();
      reported.push(event.error);
    };
    window.addEventListener('error', listener);
    const step = await liveStep();
    fireEvent.click(screen.getByRole('button', { name: 'Referee' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Referee' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'End the match' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Walkover' }));
    fireEvent.click(dialog.getByRole('button', { name: 'End match' }));
    const confirm = await screen.findByRole('button', { name: 'Confirm result' });

    vi.useFakeTimers(); // the loader shows at least SAVE_MIN_MS
    step.fail(true);
    fireEvent.click(confirm);
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The result was not saved. The device's storage failed. Try again",
    );
    expect(screen.getByRole('button', { name: 'Confirm result' })).toBeInTheDocument();
    expect(screen.queryByText(/could not read or save its data/)).toBeNull();
    window.removeEventListener('error', listener);
    expect(reported).toHaveLength(1); // the summary reports it; the session does not throw it again
    expect((await step.stored()).status).toBe('live');

    // and the device recovers: Confirm saves the walkover
    step.fail(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm result' }));
    await settle();
    expect((await step.stored()).status).toBe('abandoned');
  });

  it('a storage failure while scoring shows the boundary’s message, not an empty page', async () => {
    const step = await liveStep();
    step.fail(true);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Point to Ann' }));
      await Promise.resolve();
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This device could not read or save its data (STORAGE_UNAVAILABLE)',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
