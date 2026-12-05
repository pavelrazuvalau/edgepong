import type { ChangeSet, RecordDraft } from '../shared/change-set.js';
import type { LeagueId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';
import { countsForRating } from './ratability.js';
import { bumpTournamentHistory } from './tournament-history.js';

/** What `countsForRating` reads of a match. */
type MatchCounts = Parameters<typeof countsForRating>[0];

/**
 * Adds a bump of the league's rating watermark to `changes` (spec 4a §5.3): `version + 1` with the read
 * version expected, or a new record at version 1. The only writer of `leagueHistory`, so two commands that
 * change rated matches of one league from the same snapshot conflict on it (`CONCURRENT_MODIFICATION`).
 * Idempotent within `changes`: when the set already bumps the league, nothing is added, so several match changes
 * share one bump. A read check (`expect`) of the watermark must come before the bump in the set (the stores apply
 * changes in order; an `expect` after the put would see the new version).
 */
export async function bumpHistory(
  tx: ReadTx,
  changes: ChangeSet,
  leagueId: LeagueId,
  now: number,
): Promise<ChangeSet> {
  // Once per change set: a second put with the same read version would conflict with the first (ruling R13).
  if (changes.puts('leagueHistory', leagueId)) return changes;
  const current = await tx.get('leagueHistory', leagueId);
  if (current === undefined) {
    return changes.put('leagueHistory', { id: leagueId, createdAt: now, updatedAt: now }, null);
  }
  const { version, ...fields } = current;
  return changes.put('leagueHistory', { ...fields, updatedAt: now }, version);
}

/** One change to a match: the record before (null for a new match), after, and the time of the command. */
export interface MatchChange {
  readonly before: MatchCounts | null;
  readonly after: MatchCounts & Pick<RecordDraft<'match'>, 'leagueId' | 'tournament'>;
  readonly now: number;
}

/**
 * Adds the watermark bumps of one change to a match: its league's when it counts for the rating before or after,
 * and its tournament's whenever it is linked (spec 4b §5.2: every change to a linked match moves the tournament
 * version).
 */
export async function bumpMatchHistories(
  tx: ReadTx,
  changes: ChangeSet,
  { before, after, now }: MatchChange,
): Promise<ChangeSet> {
  let next = changes;
  if ((before !== null && countsForRating(before)) || countsForRating(after)) {
    next = await bumpHistory(tx, next, after.leagueId, now);
  }
  if (after.tournament !== null) {
    next = await bumpTournamentHistory(tx, next, after.tournament.tournamentId, now);
  }
  return next;
}
