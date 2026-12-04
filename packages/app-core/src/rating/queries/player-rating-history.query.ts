import { PlayerRatingHistoryInput, type PlayerRatingHistoryView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { leagueReader, membershipReader } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { defineQuery } from '../../shared/use-case.js';
import { currentRatings } from '../current-ratings.js';

/**
 * `rating.playerHistory` (RT-3): the rated matches of one player in a league, oldest first, with the rating
 * before and after each (data for the rating chart). Stale stored ratings are recomputed in memory
 * (`fresh: false`). A removed member still counts as a member here: their matches and entries stay (LG-4);
 * a player who never had a membership is `NOT_A_MEMBER`.
 */
export const playerRatingHistory = defineQuery<PlayerRatingHistoryInput, PlayerRatingHistoryView>(
  'rating.playerHistory',
  PlayerRatingHistoryInput,
  (deps, _ctx, { leagueId, playerId }) =>
    deps.store.read(async (tx) => {
      const league = await leagueReader.get(tx, leagueId);
      if (league === undefined) return err(appError('LEAGUE_NOT_FOUND', { leagueId }));
      if ((await membershipReader.find(tx, league.id, playerId)) === undefined) {
        return err(appError('NOT_A_MEMBER', { leagueId: league.id, playerId }));
      }
      const { fresh, entries } = await currentRatings(tx, league);
      return ok({
        fresh,
        entries: entries
          .filter((e) => e.playerId === playerId)
          .map(({ matchId, playedAt, before, after, delta }) => ({
            matchId,
            playedAt,
            before,
            after,
            delta,
          })),
      });
    }),
);
