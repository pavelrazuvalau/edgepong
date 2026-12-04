import { ChangeSet } from '../shared/change-set.js';
import type { LeagueId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';

/**
 * Adds a bump of the league's rating watermark to `changes` (spec 4a §5.3): `version + 1` with the read
 * version expected, or a new record at version 1. The only writer of `leagueHistory`, so two commands that
 * change rated matches of one league from the same snapshot conflict on it (`CONCURRENT_MODIFICATION`).
 */
export async function bumpHistory(
  tx: ReadTx,
  changes: ChangeSet,
  leagueId: LeagueId,
  now: number,
): Promise<ChangeSet> {
  const current = await tx.get('leagueHistory', leagueId);
  if (current === undefined) {
    return changes.put('leagueHistory', { id: leagueId, createdAt: now, updatedAt: now }, null);
  }
  const { version, ...fields } = current;
  return changes.put('leagueHistory', { ...fields, updatedAt: now }, version);
}
