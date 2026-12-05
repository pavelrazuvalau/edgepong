import { ChangeSet } from '../shared/change-set.js';
import type { TournamentId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';

/**
 * Adds a bump of the tournament's match watermark to `changes` (spec 4b §4.1, §4.2): `version + 1` with the read
 * version expected, or a new record at version 1. The only writer of `tournamentHistory`, so two commands that
 * change matches of one tournament from the same snapshot conflict on it (`CONCURRENT_MODIFICATION`).
 */
export async function bumpTournamentHistory(
  tx: ReadTx,
  changes: ChangeSet,
  tournamentId: TournamentId,
  now: number,
): Promise<ChangeSet> {
  const current = await tx.get('tournamentHistory', tournamentId);
  if (current === undefined) {
    return changes.put(
      'tournamentHistory',
      { id: tournamentId, createdAt: now, updatedAt: now },
      null,
    );
  }
  const { version, ...fields } = current;
  return changes.put('tournamentHistory', { ...fields, updatedAt: now }, version);
}
