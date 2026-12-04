import type { ScoreEvent } from '@edgepong/contracts';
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
import { eventIdOf, points } from './match-fixtures.js';

/** ITTF 11-point rules, best of three. */
const BO3 = {
  gamesToWin: 2,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
} as const;

/** Game 1, 11:5 for A, with a let and an undone point; game 2, 7:11, with a timeout by B (within a game). */
const FIRST_TWO_GAMES: readonly ScoreEvent[] = [
  ...points('A', 3),
  { type: 'let.called', reason: 'net-serve' },
  ...points('B', 5),
  ...points('A', 1),
  { type: 'event.undone' },
  ...points('A', 8),
  ...points('A', 3),
  { type: 'timeout.taken', side: 'B' },
  ...points('A', 4),
  ...points('B', 11),
];

/** Game 3, 11:9 for A: the match. */
const DECIDER: readonly ScoreEvent[] = [...points('B', 9), ...points('A', 11)];

const withIds = (from: number, events: readonly ScoreEvent[]) =>
  events.map((event, i) => ({ eventId: eventIdOf(from + i), event }));

/** The leaderboard and both rating histories show the one match: Δ of equal size, the winner's positive. */
async function expectOppositeDeltas(
  h: Harness,
  ctx: Ctx,
  m: { leagueId: string; matchId: string; winner: PlayerId; loser: PlayerId },
): Promise<void> {
  const { leagueId } = m;
  const view = must(await h.core.rating.leaderboard(ctx, { leagueId }), 'rating.leaderboard');
  expect(view.fresh).toBe(true);
  const [first, second] = view.rows;
  expect([first?.player.id, second?.player.id]).toEqual([m.winner, m.loser]);
  const delta = first?.lastDelta ?? 0;
  expect(delta).toBeGreaterThan(0);
  expect(second?.lastDelta).toBe(-delta);
  for (const [playerId, sign] of [[m.winner, 1] as const, [m.loser, -1] as const]) {
    const history = must(
      await h.core.rating.playerHistory(ctx, { leagueId, playerId }),
      'rating.playerHistory',
    );
    expect(history.entries).toMatchObject([
      { matchId: m.matchId, before: 1500, delta: sign * delta },
    ]);
  }
}

/**
 * J2 (spec 4a §10): profile, a second player, a league, a live Bo3 scored with events — a let, an undo, a
 * timeout — finished with confirmation (MT-7); both players see the Elo change, equal in size, opposite in sign.
 */
export async function journeyJ2(makeStore: MakeStore): Promise<void> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const bob = await newPlayer(h, ctx, 'Bob');
  const leagueId = await newLeague(h, ctx, 'Office', [bob]);
  const start = { leagueId, a: ctx.actor, b: bob, rules: BO3, firstServer: 'A', leftSide: 'A' };
  const matchId = must(await h.core.matches.start(ctx, start), 'matches.start').id;

  const first = { matchId, events: withIds(1, FIRST_TWO_GAMES) };
  expect(await h.core.matches.appendEvents(ctx, first)).toMatchObject({
    ok: true,
    value: {
      view: {
        status: 'live',
        state: {
          games: [
            [11, 5],
            [7, 11],
          ],
        },
      },
    },
  });
  const last = { matchId, events: withIds(1 + FIRST_TWO_GAMES.length, DECIDER) };
  expect(await h.core.matches.appendEvents(ctx, last)).toMatchObject({
    ok: false,
    error: { code: 'CONFIRMATION_REQUIRED' },
  });
  const confirmed = { ...last, confirmation: { confirmed: true } };
  expect(await h.core.matches.appendEvents(ctx, confirmed)).toMatchObject({
    ok: true,
    value: {
      view: {
        status: 'finished',
        outcome: {
          kind: 'played',
          winner: 'A',
          games: [
            [11, 5],
            [7, 11],
            [11, 9],
          ],
        },
      },
    },
  });

  await expectOppositeDeltas(h, ctx, { leagueId, matchId, winner: ctx.actor, loser: bob });
  expect(await h.core.matches.verify(ctx, { leagueId })).toMatchObject({
    ok: true,
    value: { ok: true },
  });
}
