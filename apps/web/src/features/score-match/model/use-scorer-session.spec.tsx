import type { MatchView } from '@edgepong/contracts';
import { appError, createAppCore, type AppCore, type Ctx, type Store } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import { err, type PlayerId } from '@edgepong/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { Component, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoreProvider, noopLogger, uuidV7Ids } from '../../../shared/api/core';
import { seededRandom } from '../../../shared/lib/random';
import { useScorerSession } from './use-scorer-session';

// Lets one test make `wouldFinish` miss a decisive event, to exercise the CONFIRMATION_REQUIRED safety net.
const decisive = vi.hoisted(() => ({ blind: false }));
vi.mock('../../../entities/match', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../entities/match')>();
  return {
    ...real,
    wouldFinish: (...args: Parameters<typeof real.wouldFinish>) =>
      decisive.blind ? null : real.wouldFinish(...args),
  };
});

const BO3 = {
  gamesToWin: 2,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
} as const;
const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

/** A store whose commits can be made to fail as a lost race (`CONCURRENT_MODIFICATION`). */
function failableStore(): { store: Store; failCommits: (on: boolean) => void } {
  const inner = createInMemoryStore();
  let failing = false;
  const store: Store = {
    ...inner,
    commit: (changes) =>
      failing
        ? Promise.resolve({
            ok: false,
            error: appError('CONCURRENT_MODIFICATION', { conflicts: [{ kind: 'match', id: 'x' }] }),
          })
        : inner.commit(changes),
  };
  return { store, failCommits: (on) => (failing = on) };
}

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

/** A league with "me" and Bob, and a live best-of-three match between them, started with A serving on the left. */
async function world() {
  const { store, failCommits } = failableStore();
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(11), clock);
  const core: AppCore = createAppCore({ store, clock, ids, logger: noopLogger });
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
      firstServer: 'A',
      leftSide: 'A',
    }),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CoreProvider core={core} ctx={ctx} ids={ids}>
      {children}
    </CoreProvider>
  );
  const stored = async (): Promise<MatchView> =>
    must(await core.matches.get(ctx, { matchId: match.id }));
  return { core, ctx, ids, matchId: match.id, wrapper, failCommits, stored };
}

async function openSession(w: Awaited<ReturnType<typeof world>>) {
  const hook = renderHook(() => useScorerSession(w.matchId), { wrapper: w.wrapper });
  await waitFor(() => expect(hook.result.current.view).not.toBeNull());
  return hook;
}

/** A one game up and 10:0 in the second: match point. */
async function toMatchPoint(session: { current: ReturnType<typeof useScorerSession> }) {
  await act(async () => {
    must(await session.current.applyEdit({ games: [[11, 0]], current: [10, 0] }));
  });
}

afterEach(() => {
  decisive.blind = false;
  vi.unstubAllGlobals();
});

describe('useScorerSession', () => {
  it('loads the match and updates its state with each point', async () => {
    const w = await world();
    const { result } = await openSession(w);
    expect(result.current.view?.state?.current).toEqual([0, 0]);
    await act(() => result.current.point('A'));
    await act(() => result.current.point('B'));
    await act(() => result.current.point('A'));
    expect(result.current.view?.state?.current).toEqual([2, 1]);
    expect((await w.stored()).state?.current).toEqual([2, 1]);
    expect(result.current.error).toBeNull();
    expect(result.current.pending).toBeNull();
  });

  it('holds the decisive point: pending, and the store still shows the match live', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    await act(() => result.current.point('A'));
    expect(result.current.pending?.event).toEqual({ type: 'point.won', side: 'A' });
    expect(result.current.pending?.final.status).toBe('finished');
    expect(result.current.pending?.final.winner).toBe('A');
    expect(result.current.pending?.final.games).toEqual([
      [11, 0],
      [11, 0],
    ]);
    const stored = await w.stored();
    expect(stored.status).toBe('live');
    expect(stored.state?.current).toEqual([10, 0]);
    expect(result.current.view?.status).toBe('live');
  });

  it('detects match point reached point by point, not only by an edit', async () => {
    const w = await world();
    const { result } = await openSession(w);
    for (let i = 0; i < 21; i += 1) await act(() => result.current.point('B'));
    expect(result.current.pending).toBeNull();
    await act(() => result.current.point('B'));
    expect(result.current.pending?.final.winner).toBe('B');
    expect((await w.stored()).status).toBe('live');
  });

  it('confirm finishes the match with a confirmation', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    await act(() => result.current.point('A'));
    let confirmed: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      confirmed = await result.current.confirm();
    });
    expect(confirmed).toEqual({ ok: true, value: { matchId: w.matchId } });
    expect(result.current.pending).toBeNull();
    expect(result.current.view?.status).toBe('finished');
    const stored = await w.stored();
    expect(stored.status).toBe('finished');
    expect(stored.outcome).toMatchObject({ kind: 'played', winner: 'A' });
    expect(stored.confirmation?.by).toBe(w.ctx.actor);
  });

  it('confirm with nothing held on a live match is MATCH_NOT_FINISHED, and stores nothing', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(() => result.current.point('A'));
    let confirmed: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      confirmed = await result.current.confirm();
    });
    expect(confirmed).toEqual({
      ok: false,
      error: { code: 'MATCH_NOT_FINISHED', details: { matchId: w.matchId, status: 'live' } },
    });
    expect(result.current.view?.state?.current).toEqual([1, 0]);
    expect((await w.stored()).status).toBe('live');
    // The session goes on scoring.
    await act(() => result.current.point('B'));
    expect(result.current.view?.state?.current).toEqual([1, 1]);
  });

  it('a second confirm after the save is ok', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    await act(() => result.current.point('A'));
    await act(async () => {
      must(await result.current.confirm());
    });
    let again: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      again = await result.current.confirm();
    });
    expect(again).toEqual({ ok: true, value: { matchId: w.matchId } });
  });

  it('confirm with nothing held on a match it did not end (opened already over) is MATCH_NOT_LIVE', async () => {
    const w = await world();
    must(
      await w.core.matches.appendEvents(w.ctx, {
        matchId: w.matchId,
        events: [
          {
            eventId: w.ids.next(),
            event: { type: 'match.abandoned', reason: 'walkover', winner: 'B' },
          },
        ],
        confirmation: { confirmed: true },
      }),
    );
    const { result } = await openSession(w);
    expect(result.current.view?.status).toBe('abandoned');
    let confirmed: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      confirmed = await result.current.confirm();
    });
    expect(confirmed).toEqual({
      ok: false,
      error: { code: 'MATCH_NOT_LIVE', details: { matchId: w.matchId, status: 'abandoned' } },
    });
  });

  it('confirm before the match is loaded is MATCH_NOT_FINISHED, naming no invented status', async () => {
    const w = await world();
    const { result } = renderHook(() => useScorerSession(w.matchId), { wrapper: w.wrapper });
    let confirmed: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      confirmed = await result.current.confirm();
    });
    expect(confirmed).toEqual({
      ok: false,
      error: { code: 'MATCH_NOT_FINISHED', details: { matchId: w.matchId, status: 'not-loaded' } },
    });
  });

  it('stores unawaited points in call order, and its log matches the store', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    // Two taps before either append settles: B saves the match point, then A wins it — held, not stored.
    await act(async () => {
      const first = result.current.point('B');
      const second = result.current.point('A');
      await Promise.all([first, second]);
    });
    expect((await w.stored()).state?.current).toEqual([10, 1]);
    expect(result.current.view?.state?.current).toEqual([10, 1]);
    expect(result.current.pending?.event).toEqual({ type: 'point.won', side: 'A' });
    expect(result.current.pending?.final.games).toEqual([
      [11, 0],
      [11, 1],
    ]);
  });

  it('ignores points while the decisive point is held', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    await act(() => result.current.point('A'));
    await act(() => result.current.point('B'));
    await act(() => result.current.undo());
    expect(result.current.pending?.event).toEqual({ type: 'point.won', side: 'A' });
    expect((await w.stored()).state?.current).toEqual([10, 0]);
  });

  it('undo after back-to-scoring removes the last stored point', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    await act(() => result.current.point('A'));
    act(() => result.current.backToScoring());
    expect(result.current.pending).toBeNull();
    expect(result.current.view?.state?.current).toEqual([10, 0]);
    await act(() => result.current.undo());
    expect(result.current.view?.state?.current).toEqual([9, 0]);
    expect(result.current.view?.state?.games).toEqual([[11, 0]]);
    expect((await w.stored()).state?.current).toEqual([9, 0]);
    // The point after the undo is not decisive any more.
    await act(() => result.current.point('A'));
    expect(result.current.pending).toBeNull();
    expect(result.current.view?.state?.current).toEqual([10, 0]);
  });

  it('undo across a game boundary reopens the previous game', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(async () => {
      must(await result.current.applyEdit({ games: [[11, 4]], current: [0, 0] }));
    });
    await act(() => result.current.undo());
    expect(result.current.view?.state?.games).toEqual([]);
    expect(result.current.view?.state?.current).toEqual([10, 4]);
  });

  it('a rejected append surfaces the error and keeps the previous view', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(() => result.current.point('A'));
    const before = result.current.view;
    w.failCommits(true);
    await act(() => result.current.point('A'));
    expect(result.current.error?.code).toBe('CONCURRENT_MODIFICATION');
    expect(result.current.view).toBe(before);
    expect((await w.stored()).state?.current).toEqual([1, 0]);
    // The failed point never joined the session's log: the next one is counted from the stored score.
    w.failCommits(false);
    await act(() => result.current.point('B'));
    expect(result.current.error).toBeNull();
    expect(result.current.view?.state?.current).toEqual([1, 1]);
  });

  it('a rejected point does not count towards match point', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(async () => {
      must(await result.current.applyEdit({ games: [[11, 0]], current: [9, 0] }));
    });
    w.failCommits(true);
    await act(() => result.current.point('A'));
    w.failCommits(false);
    await act(() => result.current.point('A'));
    expect(result.current.pending).toBeNull();
    expect(result.current.view?.state?.current).toEqual([10, 0]);
    await act(() => result.current.point('A'));
    expect(result.current.pending?.final.winner).toBe('A');
  });

  it('a failed confirm keeps the decisive point held and surfaces the error', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    await act(() => result.current.point('A'));
    w.failCommits(true);
    let confirmed: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      confirmed = await result.current.confirm();
    });
    expect(confirmed?.ok).toBe(false);
    expect(result.current.error?.code).toBe('CONCURRENT_MODIFICATION');
    expect(result.current.pending?.final.winner).toBe('A');
    expect((await w.stored()).status).toBe('live');
    w.failCommits(false);
    await act(async () => {
      confirmed = await result.current.confirm();
    });
    expect(confirmed?.ok).toBe(true);
    expect(result.current.error).toBeNull();
    expect((await w.stored()).status).toBe('finished');
  });

  it('holds a retirement from the referee like a decisive point', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(() => result.current.point('B'));
    await act(() =>
      result.current.referee({ type: 'match.abandoned', reason: 'retired', winner: 'B' }),
    );
    expect(result.current.pending?.final.status).toBe('abandoned');
    expect((await w.stored()).status).toBe('live');
    await act(async () => {
      must(await result.current.confirm());
    });
    expect((await w.stored()).status).toBe('abandoned');
  });

  it('holds an abandonment without a winner, which the core would store unconfirmed', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(() => result.current.referee({ type: 'match.abandoned', reason: 'other' }));
    expect(result.current.pending?.final).toMatchObject({ status: 'abandoned', winner: null });
    expect((await w.stored()).status).toBe('live');
    act(() => result.current.backToScoring());
    expect(result.current.pending).toBeNull();
    expect((await w.stored()).status).toBe('live');
  });

  it('holds the event when the core asks for a confirmation the session did not foresee', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await toMatchPoint(result);
    decisive.blind = true;
    await act(() => result.current.point('A'));
    expect(result.current.error).toBeNull();
    expect(result.current.pending?.final.status).toBe('finished');
    expect((await w.stored()).status).toBe('live');
    await act(async () => {
      must(await result.current.confirm());
    });
    expect((await w.stored()).status).toBe('finished');
  });

  it('a confirmation the core asks for but the client fold does not see is reported, not held', async () => {
    const w = await world();
    const { result } = await openSession(w);
    // another device brings the stored match to match point behind this session's back
    must(
      await w.core.matches.appendEvents(w.ctx, {
        matchId: w.matchId,
        events: [...Array(21).keys()].map(() => ({
          eventId: w.ids.next(),
          event: { type: 'point.won', side: 'A' } as const,
        })),
      }),
    );
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    await act(() => result.current.point('A'));
    vi.unstubAllGlobals();
    expect(result.current.pending).toBeNull();
    expect(result.current.error?.code).toBe('CONFIRMATION_REQUIRED');
    expect(report).toHaveBeenCalledTimes(1);
    expect(String(report.mock.calls[0]?.[0])).toMatch(/fold disagreement/);
    expect((await w.stored()).status).toBe('live');
  });

  it('a let this session stored stands until it is undone (a let is a rally, Law 2.5)', async () => {
    const w = await world();
    const { result } = await openSession(w);
    expect(result.current.letCalled).toBe(false);
    await act(() => result.current.referee({ type: 'let.called' }));
    expect(result.current.letCalled).toBe(true);
    await act(() => result.current.referee({ type: 'sides.swapped' }));
    expect(result.current.letCalled).toBe(true);
    await act(() => result.current.undo());
    await act(() => result.current.undo());
    expect(result.current.letCalled).toBe(false);
  });

  it('applyEdit rejects a lower target without appending', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(() => result.current.point('A'));
    let edited: Awaited<ReturnType<typeof result.current.applyEdit>> | undefined;
    await act(async () => {
      edited = await result.current.applyEdit({ games: [], current: [0, 0] });
    });
    expect(edited).toEqual({ ok: false, error: 'lower-than-current' });
    expect((await w.stored()).state?.current).toEqual([1, 0]);
  });

  it('applyEdit sends a long edit in batches the core accepts', async () => {
    const w = await world();
    const { result } = await openSession(w);
    await act(async () => {
      must(await result.current.applyEdit({ games: [[30, 28]], current: [29, 30] }));
    });
    expect(result.current.view?.state?.games).toEqual([[30, 28]]);
    expect(result.current.view?.state?.current).toEqual([29, 30]);
  });

  it('applyEdit refused part-way says how many points were stored', async () => {
    const w = await world();
    const { result } = await openSession(w);
    // the first batch of 100 is stored, the second loses a race
    const real = w.core.matches.appendEvents.bind(w.core.matches);
    vi.spyOn(w.core.matches, 'appendEvents')
      .mockImplementationOnce(real)
      .mockResolvedValueOnce(
        err(appError('CONCURRENT_MODIFICATION', { conflicts: [{ kind: 'match', id: 'x' }] })),
      );
    let edited: Awaited<ReturnType<typeof result.current.applyEdit>> | undefined;
    await act(async () => {
      edited = await result.current.applyEdit({ games: [[30, 28]], current: [29, 30] });
    });
    expect(edited).toMatchObject({
      ok: false,
      error: {
        kind: 'rejected',
        applied: 100,
        total: 117,
        error: { code: 'CONCURRENT_MODIFICATION' },
      },
    });
    expect(result.current.error?.code).toBe('CONCURRENT_MODIFICATION');
    const stored = (await w.stored()).state;
    expect((stored?.games[0]?.[0] ?? 0) + (stored?.games[0]?.[1] ?? 0)).toBe(58);
  });

  it('applyEdit that throws part-way says how many points were stored, and does not reject', async () => {
    const w = await world();
    const { result } = await openSession(w);
    // the first batch of 100 is stored, the device's storage fails on the second
    const real = w.core.matches.appendEvents.bind(w.core.matches);
    vi.spyOn(w.core.matches, 'appendEvents')
      .mockImplementationOnce(real)
      .mockRejectedValueOnce(new Error('disk full'));
    let edited: Awaited<ReturnType<typeof result.current.applyEdit>> | undefined;
    await act(async () => {
      edited = await result.current.applyEdit({ games: [[30, 28]], current: [29, 30] });
    });
    expect(edited).toEqual({
      ok: false,
      error: { kind: 'threw', applied: 100, total: 117, thrown: new Error('disk full') },
    });
    const stored = (await w.stored()).state;
    expect((stored?.games[0]?.[0] ?? 0) + (stored?.games[0]?.[1] ?? 0)).toBe(58);
    expect(result.current.view?.state).toEqual(stored); // the view shows what was stored
  });

  it('refuses to resume a match that is not at its start (needs a core query for its events)', async () => {
    const w = await world();
    must(
      await w.core.matches.appendEvents(w.ctx, {
        matchId: w.matchId,
        events: [{ eventId: w.ids.next(), event: { type: 'point.won', side: 'A' } }],
      }),
    );
    const caught: unknown[] = [];
    class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
      override state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      override componentDidCatch(error: unknown) {
        caught.push(error);
      }
      override render() {
        return this.state.failed ? null : this.props.children;
      }
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderHook(() => useScorerSession(w.matchId), {
      wrapper: ({ children }) => (
        <w.wrapper>
          <Boundary>{children}</Boundary>
        </w.wrapper>
      ),
    });
    await waitFor(() => expect(caught).toHaveLength(1));
    quiet.mockRestore();
    expect(String(caught[0])).toMatch(/not at its start/);
  });

  it("a throw from the previous match's call in flight does not end the next match's screen", async () => {
    const w = await world();
    const other = must(
      await w.core.matches.start(w.ctx, {
        leagueId: (await w.stored()).leagueId,
        a: (await w.stored()).a,
        b: (await w.stored()).b,
        firstServer: 'B',
        leftSide: 'B',
      }),
    );
    let fail: (thrown: unknown) => void = () => undefined;
    vi.spyOn(w.core.matches, 'appendEvents').mockImplementationOnce(
      () => new Promise((_, reject) => (fail = reject)),
    );
    const hook = renderHook(({ id }) => useScorerSession(id), {
      wrapper: w.wrapper,
      initialProps: { id: w.matchId },
    });
    await waitFor(() => expect(hook.result.current.view).not.toBeNull());
    void hook.result.current.point('A'); // in flight on the first match
    hook.rerender({ id: other.id });
    await waitFor(() => expect(hook.result.current.view?.id).toBe(other.id));
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    await act(async () => {
      fail(new Error('disk full'));
      await Promise.resolve();
    });
    vi.unstubAllGlobals();
    expect(hook.result.current.view?.id).toBe(other.id); // still rendering, not thrown
    expect(report).toHaveBeenCalledWith(new Error('disk full')); // but not dropped either
  });

  it("one screen reused across matches reports a match's throw once and never throws it into a later screen", async () => {
    const w = await world();
    const { leagueId, a, b } = await w.stored();
    const start = async () =>
      must(await w.core.matches.start(w.ctx, { leagueId, a, b, firstServer: 'B', leftSide: 'B' }));
    const second = await start();
    const third = await start();
    let fail: (thrown: unknown) => void = () => undefined;
    vi.spyOn(w.core.matches, 'appendEvents').mockImplementationOnce(
      () => new Promise((_, reject) => (fail = reject)),
    );
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const hook = renderHook(({ id }) => useScorerSession(id), {
      wrapper: w.wrapper,
      initialProps: { id: w.matchId },
    });
    const showing = async (id: string) => {
      hook.rerender({ id });
      await waitFor(() => expect(hook.result.current.view?.id).toBe(id));
    };
    await waitFor(() => expect(hook.result.current.view).not.toBeNull());
    void hook.result.current.point('A'); // in flight on the first match
    await showing(second.id);
    await act(async () => {
      fail(new Error('disk full'));
      await Promise.resolve();
    });
    await showing(third.id);
    expect(report).toHaveBeenCalledTimes(1); // not again when the screen moves on
    await showing(w.matchId); // back to the first match: a fresh screen, not its old error
    vi.unstubAllGlobals();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(new Error('disk full'));
  });

  it('a point that throws after the scorer unmounted is reported, not dropped', async () => {
    const w = await world();
    let fail: (thrown: unknown) => void = () => undefined;
    const append = vi
      .spyOn(w.core.matches, 'appendEvents')
      .mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    const hook = await openSession(w);
    const point = hook.result.current.point('A');
    await waitFor(() => expect(append).toHaveBeenCalledOnce()); // in flight
    hook.unmount();
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    fail(new Error('disk full'));
    await point; // a point's throw never rejects its call
    expect(report).toHaveBeenCalledWith(new Error('disk full'));
  });

  it('a load that throws after the scorer unmounted is reported, not dropped', async () => {
    const w = await world();
    let fail: (thrown: unknown) => void = () => undefined;
    vi.spyOn(w.core.matches, 'get').mockImplementationOnce(
      () => new Promise((_, reject) => (fail = reject)),
    );
    const hook = renderHook(() => useScorerSession(w.matchId), { wrapper: w.wrapper });
    hook.unmount();
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    fail(new Error('disk full'));
    await waitFor(() => expect(report).toHaveBeenCalledWith(new Error('disk full')));
  });

  it('surfaces an unknown match as an error', async () => {
    const w = await world();
    const { result } = renderHook(() => useScorerSession('missing'), { wrapper: w.wrapper });
    await waitFor(() => expect(result.current.error?.code).toBe('MATCH_NOT_FOUND'));
    expect(result.current.view).toBeNull();
  });
});
