import { LeaderboardInput, type LeaderboardRow, type LeaderboardView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { leagueReader, membershipReader } from '../../leagues/index.js';
import { playerReader, toPlayerView } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { StorageError, type StorageFailureReason } from '../../shared/storage-error.js';
import type { RecordKind } from '../../shared/records.js';
import type { ReadTx } from '../../shared/store.js';
import { defineQuery } from '../../shared/use-case.js';
import { currentRatings, type DatedEntry } from '../current-ratings.js';
import type { ProjectedStanding } from '../project.js';

const codeUnits = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);

/** Rating desc, then display name, then player id (code-unit order: the same on every host). */
const byStanding = (x: LeaderboardRow, y: LeaderboardRow): number =>
  y.rating - x.rating ||
  codeUnits(x.player.displayName, y.player.displayName) ||
  codeUnits(x.player.id, y.player.id);

/**
 * `rating.leaderboard` (RT-3): the standings of the league's active members with at least one rated match,
 * with the Δ of each one's latest rated match. Stale stored ratings are recomputed in memory
 * (`fresh: false`, spec 4a §5.3). A removed member leaves the board; their entries stay. A rated player
 * without a player record or a membership, or a standing without entries, is corrupt data
 * (`STORAGE_CORRUPTED`).
 */
export const leaderboard = defineQuery<LeaderboardInput, LeaderboardView>(
  'rating.leaderboard',
  LeaderboardInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const league = await leagueReader.get(tx, input.leagueId);
      if (league === undefined) {
        return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
      }
      const { fresh, entries, standings } = await currentRatings(tx, league);
      const lastDelta = new Map(entries.map((e: DatedEntry) => [e.playerId, e.delta]));
      const meId = await playerReader.meId(tx);
      const rows: LeaderboardRow[] = [];
      for (const s of standings) {
        if (s.ratedMatches === 0 || !(await isActiveMember(tx, s))) continue;
        const player = await playerReader.get(tx, s.playerId);
        if (player === undefined) throw corrupted('player', s.playerId, 'dangling-reference');
        const delta = lastDelta.get(s.playerId);
        if (delta === undefined) throw corrupted('ratingStanding', s.id, 'no-rating-entries');
        const { rating, ratedMatches } = s;
        rows.push({ player: toPlayerView(player, meId), rating, ratedMatches, lastDelta: delta });
      }
      return ok({ leagueId: league.id, fresh, rows: rows.sort(byStanding) });
    }),
);

/** Whether the rated player of `s` is an active member; a rated player without a membership is corrupt. */
async function isActiveMember(tx: ReadTx, s: ProjectedStanding): Promise<boolean> {
  const membership = await membershipReader.find(tx, s.leagueId, s.playerId);
  if (membership === undefined) {
    throw corrupted('membership', `${s.leagueId}:${s.playerId}`, 'dangling-reference');
  }
  return membership.removedAt === null;
}

const corrupted = (kind: RecordKind, id: string, reason: StorageFailureReason) =>
  new StorageError('STORAGE_CORRUPTED', { kind, id, reason });
