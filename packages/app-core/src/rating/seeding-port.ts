import { leagueReader } from '../leagues/index.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import { currentRatings } from './current-ratings.js';

/** A player's rating as a tournament draw seeds by it. */
export interface SeedingRating {
  readonly playerId: string;
  readonly rating: number;
}

/**
 * What `rating` gives a tournament draw by rating (TR-3; `tournaments/seeding-ratings.ts` declares the port):
 * the current league rating of each of `playerIds`, in their order — the stored projection when current, else
 * recomputed in memory, as the leaderboard reads it (`currentRatings`) — and the league's start rating for a
 * player without rated matches. Never writes. The league of a tournament must exist: a missing one is
 * `STORAGE_CORRUPTED`.
 */
export async function seedingRatings(
  tx: ReadTx,
  leagueId: string,
  playerIds: readonly string[],
): Promise<readonly SeedingRating[]> {
  const league = await leagueReader.get(tx, leagueId);
  if (league === undefined) {
    throw new StorageError('STORAGE_CORRUPTED', {
      kind: 'league',
      id: leagueId,
      reason: 'dangling-reference',
    });
  }
  const { standings } = await currentRatings(tx, league);
  const rated = new Map(standings.map((s) => [s.playerId as string, s.rating]));
  const start = league.rating.params.initialRating;
  return playerIds.map((playerId) => ({ playerId, rating: rated.get(playerId) ?? start }));
}
