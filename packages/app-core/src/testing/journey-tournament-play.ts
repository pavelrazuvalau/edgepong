import type { FixtureView, MatchOutcome, StandingView, TournamentView } from '@edgepong/contracts';
import { expect } from 'vitest';
import type { Ctx } from '../shared/ctx.js';
import { defined, must, type Harness } from './journey-harness.js';
import { eventIdOf, points } from './match-fixtures.js';
import { ratingRows, expectedRows, type RatingRow } from './rating-oracle.js';

/** One tournament played through the facade: the harness, the actor, and where the next scorer event id starts. */
export interface Played {
  readonly h: Harness;
  readonly ctx: Ctx;
  readonly leagueId: string;
  readonly tournamentId: string;
  nextEvent: number;
}

type Side = 'A' | 'B';

/** `tournaments.get`, asserted to succeed. */
export const viewOf = async (p: Played): Promise<TournamentView> =>
  must(await p.h.core.tournaments.get(p.ctx, { tournamentId: p.tournamentId }), 'tournaments.get');

/** The stage `stageId` of a view. */
export const stageOf = (v: TournamentView, stageId: string): TournamentView['stages'][number] =>
  defined(
    v.stages.find((s) => s.stageId === stageId),
    `stage ${stageId}`,
  );

/** The fixture `id` of a view. */
export const fixtureOf = (v: TournamentView, id: string): FixtureView =>
  defined(
    v.stages.flatMap((s) => s.fixtures).find((x) => x.id === id),
    `fixture ${id}`,
  );

/** The player on `side` of a fixture; throws for a slot or a bye. */
export function sideOf(f: FixtureView, side: Side): string {
  const s = side === 'A' ? f.a : f.b;
  if (s.kind !== 'player') throw new Error(`sideOf: ${f.id} ${side} is ${s.kind}`);
  return s.playerId;
}

/** The side of `playerId` in a fixture. */
export const sideOfPlayer = (f: FixtureView, playerId: string): Side =>
  sideOf(f, 'A') === playerId ? 'A' : 'B';

/** The seed of every entry, by player id. */
export const seedsOf = (v: TournamentView): ReadonlyMap<string, number> =>
  new Map(v.entries.map((e) => [e.playerId, defined(e.seed, `seed of ${e.playerId}`)]));

/** The side of the better seed: the journey's winner of every match it does not single out. */
export function favourite(v: TournamentView, f: FixtureView): Side {
  const seeds = seedsOf(v);
  const seed = (side: Side) => defined(seeds.get(sideOf(f, side)), `seed in ${f.id}`);
  return seed('A') < seed('B') ? 'A' : 'B';
}

/** The standing of rank `rank` in group `groupId`. */
export const rankIn = (standings: readonly StandingView[], groupId: string, rank: number): string =>
  defined(
    standings.find((s) => s.groupId === groupId && s.rank === rank),
    `rank ${rank} in ${groupId}`,
  ).playerId;

/** A best-of-one game won by `winner`, 11–`loser`. */
export const bo1 = (winner: Side, loser = 6): MatchOutcome => ({
  kind: 'played',
  winner,
  games: [winner === 'A' ? [11, loser] : [loser, 11]],
});

/** `tournaments.startMatch`, asserted; returns the match id. */
export async function start(p: Played, fixtureId: string): Promise<string> {
  const input = { tournamentId: p.tournamentId, fixtureId, firstServer: 'A', leftSide: 'B' };
  return must(await p.h.core.tournaments.startMatch(p.ctx, input), 'tournaments.startMatch').id;
}

/** What `score` appends: `n` points for `side`; `ends`: the last of them ends the match (confirmed, MT-7). */
export interface Rally {
  readonly side: Side;
  readonly n: number;
  readonly ends: boolean;
}

/** Scores a rally on a live match through `matches.appendEvents`; asserts the match ends exactly when it should. */
export async function score(p: Played, matchId: string, { side, n, ends }: Rally): Promise<void> {
  const events = points(side, n).map((event) => ({ eventId: eventIdOf(p.nextEvent++), event }));
  const input = { matchId, events, ...(ends ? { confirmation: { confirmed: true } } : {}) };
  const { view } = must(await p.h.core.matches.appendEvents(p.ctx, input), 'matches.appendEvents');
  expect(view.status, `match ${matchId} after ${n} points`).toBe(ends ? 'finished' : 'live');
}

/** Plays fixture `fixtureId` live to an 11–0 win of `winner`; returns the match id. */
export async function playLive(p: Played, fixtureId: string, winner: Side): Promise<string> {
  const matchId = await start(p, fixtureId);
  await score(p, matchId, { side: winner, n: 11, ends: true });
  return matchId;
}

/** `tournaments.recordResult` after the fact, confirmed and asserted; returns the match id. */
export async function record(p: Played, fixtureId: string, outcome: MatchOutcome): Promise<string> {
  const input = {
    tournamentId: p.tournamentId,
    fixtureId,
    outcome,
    confirmation: { confirmed: true },
  };
  return must(await p.h.core.tournaments.recordResult(p.ctx, input), 'tournaments.recordResult').id;
}

/** The leaderboard as rating rows (by player id), asserted fresh. */
export async function ratingOf(p: Played): Promise<RatingRow[]> {
  const board = must(
    await p.h.core.rating.leaderboard(p.ctx, { leagueId: p.leagueId }),
    'rating.leaderboard',
  );
  expect(board.fresh, 'the leaderboard is fresh after a tournament command').toBe(true);
  return ratingRows(board);
}

/** The leaderboard equals a full Elo recompute from level 0 (rated, played, not voided matches only). */
export async function expectRatingFromLevelZero(p: Played): Promise<RatingRow[]> {
  const rows = await ratingOf(p);
  expect(rows).toEqual(await expectedRows(p.h.core, p.ctx, p.leagueId));
  return rows;
}

/** The row of `playerId`, or undefined when it has no rated match. */
export const rowOf = (rows: readonly RatingRow[], playerId: string): RatingRow | undefined =>
  rows.find((r) => r.playerId === playerId);

/** Both players' ratings moved and each has one more rated match. */
export function expectMoved(
  before: readonly RatingRow[],
  after: readonly RatingRow[],
  players: readonly string[],
): void {
  for (const playerId of players) {
    const was = defined(rowOf(before, playerId), `${playerId} rated before`);
    const now = defined(rowOf(after, playerId), `${playerId} rated after`);
    expect(now.ratedMatches, `${playerId}: one more rated match`).toBe(was.ratedMatches + 1);
    expect(now.rating, `${playerId}: the rating moved`).not.toBe(was.rating);
  }
}
