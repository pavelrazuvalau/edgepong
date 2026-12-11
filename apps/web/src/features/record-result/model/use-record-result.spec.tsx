import { createAppCore, type AppCore, type Ctx } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import type { PlayerId } from '@edgepong/domain';
import type { MatchOutcome } from '@edgepong/domain/scoring';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CoreProvider, noopLogger, uuidV7Ids } from '../../../shared/api/core';
import { seededRandom } from '../../../shared/lib/random';
import { BO3 } from '../../../test-utils/live-state';
import { useRecordResult, type RecordResultArgs } from './use-record-result';

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };
const OUTCOME: MatchOutcome = {
  kind: 'played',
  winner: 'B',
  games: [
    [11, 7],
    [9, 11],
    [8, 11],
  ],
};

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

/** Ann ("me") and Bob in a best-of-three league over the in-memory core. */
async function world() {
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(21), clock);
  const core: AppCore = createAppCore({
    store: createInMemoryStore(),
    clock,
    ids,
    logger: noopLogger,
  });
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
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CoreProvider core={core} ctx={ctx} ids={ids}>
      {children}
    </CoreProvider>
  );
  const args: RecordResultArgs = {
    leagueId: league.id,
    players: { A: me.actor, B: bob.id },
    names: { A: 'Ann', B: 'Bob' },
    rules: BO3,
    rated: true,
    outcome: OUTCOME,
    back: vi.fn(),
  };
  return { core, ctx, wrapper, args, leagueId: league.id };
}

describe('useRecordResult', () => {
  it('gives the summary the entered result folded by the domain, A on the left', async () => {
    const w = await world();
    const { result } = renderHook(() => useRecordResult(w.args), { wrapper: w.wrapper });
    const input = result.current;
    expect(input.leftSide).toBe('A');
    expect(input.final.status).toBe('finished');
    expect(input.final.winner).toBe('B');
    expect(input.final.games).toEqual(OUTCOME.games);
    expect(input.names).toEqual({ A: 'Ann', B: 'Bob' });
    expect(input.players).toEqual(w.args.players);
    expect(input.rated).toBe(true);
    expect(input.leagueId).toBe(w.leagueId);
  });

  it('confirm records the result with the MT-7 confirmation and returns the match id', async () => {
    const w = await world();
    const spy = vi.spyOn(w.core.matches, 'recordResult');
    const { result } = renderHook(() => useRecordResult(w.args), { wrapper: w.wrapper });
    let saved: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    await act(async () => {
      saved = await result.current.confirm();
    });
    expect(spy).toHaveBeenCalledWith(w.ctx, {
      leagueId: w.leagueId,
      a: w.args.players.A,
      b: w.args.players.B,
      rules: BO3,
      rated: true,
      outcome: OUTCOME,
      confirmation: { confirmed: true },
    });
    if (!saved?.ok) throw new Error('not saved');
    const page = must(await w.core.matches.list(w.ctx, { leagueId: w.leagueId }));
    expect(page.matches.map((m) => m.id)).toEqual([saved.value.matchId]);
    expect(page.matches[0]?.outcome).toEqual(OUTCOME);
  });

  it('a second confirm never records the match twice', async () => {
    const w = await world();
    const spy = vi.spyOn(w.core.matches, 'recordResult');
    const { result } = renderHook(() => useRecordResult(w.args), { wrapper: w.wrapper });
    await act(async () => {
      const [first, second] = await Promise.all([
        result.current.confirm(),
        result.current.confirm(),
      ]);
      expect(second).toEqual(first);
    });
    await act(async () => {
      await result.current.confirm();
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a refused save is returned and can be tried again', async () => {
    const w = await world();
    const { result } = renderHook(
      () => useRecordResult({ ...w.args, players: { A: w.args.players.A, B: 'no-such-player' } }),
      { wrapper: w.wrapper },
    );
    let first: Awaited<ReturnType<typeof result.current.confirm>> | undefined;
    let second: typeof first;
    await act(async () => {
      first = await result.current.confirm();
      second = await result.current.confirm();
    });
    expect(first?.ok).toBe(false);
    expect(second?.ok).toBe(false);
    expect(second).not.toBe(first);
  });

  it('back returns to the form', async () => {
    const w = await world();
    const { result } = renderHook(() => useRecordResult(w.args), { wrapper: w.wrapper });
    result.current.back();
    expect(w.args.back).toHaveBeenCalledTimes(1);
  });
});
