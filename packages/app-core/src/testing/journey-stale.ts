import { expect } from 'vitest';
import {
  formatLine,
  newLeague,
  newPlayer,
  openCore,
  setUpMe,
  type MakeStore,
} from './journey-harness.js';
import { board, recordJ3, rowsOf } from './journey-results.js';
import { touchRatingState } from './racing-store.js';

/**
 * A lost refresh (spec 4a §5.3): another writer's `ratingState` is committed just before the composition's
 * refresh, which then is `CONCURRENT_MODIFICATION` → `warn rating.refresh.conflict`. The leaderboard is still
 * right (`fresh: false`, recomputed in memory) and the next refresh persists it. With `printLog`, prints the
 * journey's log lines: the owner's showcase of real log lines (spec 4a §4.3).
 */
export async function journeyStale(makeStore: MakeStore, printLog: boolean): Promise<void> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const bob = await newPlayer(h, ctx, 'Bob');
  const leagueId = await newLeague(h, ctx, 'Office', [bob]);
  await recordJ3(h, ctx, { leagueId, a: ctx.actor, b: bob, playedAt: 1000 });

  h.racing.beforeNextRatingCommit((store) => touchRatingState(store, leagueId));
  await recordJ3(h, ctx, { leagueId, a: ctx.actor, b: bob, playedAt: 2000 });

  expect(h.logger.lines).toContainEqual({
    level: 'warn',
    event: 'rating.refresh.conflict',
    fields: { leagueId },
  });
  const stale = await board(h, ctx, leagueId);
  expect(stale.fresh).toBe(false);
  expect(await rowsOf(h, ctx, leagueId)).toEqual([
    ['Ann', 1538, 2, 18],
    ['Bob', 1462, 2, -18],
  ]);
  const watermark = { level: 2, kind: 'ratingState', id: leagueId };
  expect(await h.core.rating.verify(ctx, { leagueId })).toEqual({
    ok: true,
    value: { leagueId, ok: false, fresh: false, mismatches: [watermark] },
  });

  expect(await h.core.rating.refresh(ctx, { leagueId })).toEqual({
    ok: true,
    value: { refreshed: true },
  });
  expect(await board(h, ctx, leagueId)).toEqual({ ...stale, fresh: true });
  expect(await h.core.rating.verify(ctx, { leagueId })).toMatchObject({
    ok: true,
    value: { ok: true, fresh: true },
  });
  if (printLog) hostConsole.console?.log(h.logger.lines.map(formatLine).join('\n'));
}

// The package compiles without DOM or Node types; the showcase prints through the host's console if it has one.
const hostConsole = globalThis as { console?: { log(text: string): void } };
