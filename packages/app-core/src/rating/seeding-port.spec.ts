import { describe, expect, it } from 'vitest';
import { StorageError } from '../shared/storage-error.js';
import { OPPONENT_ID, recordJ3 } from '../testing/match-fixtures.js';
import { refresh } from '../testing/rating-fixtures.js';
import { leagueWith, memberId } from '../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../testing/use-case-setup.js';
import { currentRatings } from './current-ratings.js';
import { seedingRatings } from './seeding-port.js';

const START = 1500;

describe('seedingRatings (the rating side of tournaments’ SeedingRatingsPort)', () => {
  it('gives the current rating of each player in the given order, the start rating without one', async () => {
    const s = await leagueWith(3);
    await recordJ3(s);
    const league = await s.deps.store.read((tx) => tx.get('league', s.leagueId));
    if (league === undefined) throw new Error('no league');
    expect(league.rating.params.initialRating).toBe(START);
    const players = [memberId(3), OPPONENT_ID, ACTOR_ID];
    const [ratings, current] = await s.deps.store.read(async (tx) => [
      await seedingRatings(tx, s.leagueId, players),
      await currentRatings(tx, league),
    ]);
    const ratingOf = (id: string) => current.standings.find((x) => x.playerId === id)?.rating;
    expect(ratings).toEqual([
      { playerId: memberId(3), rating: START },
      { playerId: OPPONENT_ID, rating: ratingOf(OPPONENT_ID) },
      { playerId: ACTOR_ID, rating: ratingOf(ACTOR_ID) },
    ]);
    expect(ratingOf(ACTOR_ID)).toBeGreaterThan(START);
    expect(ratingOf(OPPONENT_ID)).toBeLessThan(START);
  });

  it('reads the stored projection the same as a stale one', async () => {
    const s = await leagueWith(2);
    await recordJ3(s);
    const read = () =>
      s.deps.store.read((tx) => seedingRatings(tx, s.leagueId, [ACTOR_ID, OPPONENT_ID]));
    const stale = await read();
    await refresh(s);
    expect(await read()).toEqual(stale);
  });

  it('throws STORAGE_CORRUPTED for a league that does not exist', async () => {
    const s = await leagueWith(2);
    const ghost = '00000000-0009-7000-8000-000000000009';
    await expect(s.deps.store.read((tx) => seedingRatings(tx, ghost, [ACTOR_ID]))).rejects.toThrow(
      StorageError,
    );
  });
});
