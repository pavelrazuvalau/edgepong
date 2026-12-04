import type { PlayerId } from '@edgepong/domain';
import { expect } from 'vitest';
import type { Ctx } from '../shared/ctx.js';
import {
  must,
  newLeague,
  newPlayer,
  openCore,
  setUpMe,
  type Harness,
  type MakeStore,
} from './journey-harness.js';
import { J3_OUTCOME } from './match-fixtures.js';

/** J3 corrected: the opponent (B) won 3:2, which flips the rating change. */
const B_WON_3_2 = {
  kind: 'played',
  winner: 'B',
  games: [
    [11, 7],
    [9, 11],
    [11, 5],
    [8, 11],
    [9, 11],
  ],
} as const;

/** A J3 result (3:1, won by A) to record, rated and confirmed. */
export interface J3Input {
  readonly leagueId: string;
  readonly a: PlayerId;
  readonly b: PlayerId;
  readonly playedAt?: number;
}

/** Records J3 as `input` says; returns the match id. */
export async function recordJ3(h: Harness, ctx: Ctx, input: J3Input): Promise<string> {
  const full = { ...input, rated: true, outcome: J3_OUTCOME, confirmation: { confirmed: true } };
  return must(await h.core.matches.recordResult(ctx, full), 'matches.recordResult').id;
}

export const board = async (h: Harness, ctx: Ctx, leagueId: string) =>
  must(await h.core.rating.leaderboard(ctx, { leagueId }), 'rating.leaderboard');

/** `[displayName, rating, ratedMatches, lastDelta]` per row, in leaderboard order. */
export const rowsOf = async (h: Harness, ctx: Ctx, leagueId: string) =>
  (await board(h, ctx, leagueId)).rows.map((r) => [
    r.player.displayName,
    r.rating,
    r.ratedMatches,
    r.lastDelta,
  ]);

/** J3 (spec 4a §10): a result entered after the fact counts at once; its correction recomputes the rating. */
export async function journeyJ3(makeStore: MakeStore): Promise<void> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const bob = await newPlayer(h, ctx, 'Bob');
  const leagueId = await newLeague(h, ctx, 'Office', [bob]);

  const matchId = await recordJ3(h, ctx, { leagueId, a: ctx.actor, b: bob });
  expect((await board(h, ctx, leagueId)).fresh).toBe(true);
  expect(await rowsOf(h, ctx, leagueId)).toEqual([
    ['Ann', 1520, 1, 20],
    ['Bob', 1480, 1, -20],
  ]);

  const correction = { matchId, outcome: B_WON_3_2, reason: 'entered the wrong winner' };
  expect(await h.core.matches.correctResult(ctx, correction)).toMatchObject({
    ok: false,
    error: { code: 'CONFIRMATION_REQUIRED' },
  });
  const confirmed = { ...correction, confirmation: { confirmed: true } };
  expect(await h.core.matches.correctResult(ctx, confirmed)).toMatchObject({
    ok: true,
    value: { outcome: B_WON_3_2 },
  });
  expect((await board(h, ctx, leagueId)).fresh).toBe(true);
  expect(await rowsOf(h, ctx, leagueId)).toEqual([
    ['Bob', 1520, 1, 20],
    ['Ann', 1480, 1, -20],
  ]);
  expect(await h.core.rating.verify(ctx, { leagueId })).toMatchObject({
    ok: true,
    value: { ok: true, fresh: true },
  });
}

/**
 * J8 (spec 4a §10): one player in two leagues has a rating in each; a match in one leaves the other as is; the
 * player's match history lists both leagues (MT-5).
 */
export async function journeyJ8(makeStore: MakeStore): Promise<void> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const bob = await newPlayer(h, ctx, 'Bob');
  const cid = await newPlayer(h, ctx, 'Cid');
  const office = await newLeague(h, ctx, 'Office', [bob]);
  const training = await newLeague(h, ctx, 'Training', [cid]);

  await recordJ3(h, ctx, { leagueId: office, a: ctx.actor, b: bob });
  await recordJ3(h, ctx, { leagueId: training, a: cid, b: ctx.actor });
  expect(await rowsOf(h, ctx, office)).toEqual([
    ['Ann', 1520, 1, 20],
    ['Bob', 1480, 1, -20],
  ]);
  expect(await rowsOf(h, ctx, training)).toEqual([
    ['Cid', 1520, 1, 20],
    ['Ann', 1480, 1, -20],
  ]);

  const before = await board(h, ctx, training);
  const history = { leagueId: training, playerId: ctx.actor };
  const mine = must(await h.core.rating.playerHistory(ctx, history), 'rating.playerHistory');
  await recordJ3(h, ctx, { leagueId: office, a: ctx.actor, b: bob, playedAt: h.clock.now() + 1 });

  expect(await board(h, ctx, training)).toEqual(before);
  expect(await h.core.rating.playerHistory(ctx, history)).toEqual({ ok: true, value: mine });
  expect((await rowsOf(h, ctx, office))[0]).toEqual(['Ann', 1538, 2, 18]);

  // MT-5: Ann's history spans both leagues (the multi-entry byPlayer index), paged with the cursor.
  const byAnn = { playerId: ctx.actor, limit: 2 };
  const first = must(await h.core.matches.list(ctx, byAnn), 'matches.list');
  const rest = must(
    await h.core.matches.list(ctx, { ...byAnn, before: first.next }),
    'matches.list',
  );
  expect([...first.matches, ...rest.matches].map((m) => m.leagueId).sort()).toEqual(
    [office, office, training].sort(),
  );
  expect(rest.next).toBeNull();
}
