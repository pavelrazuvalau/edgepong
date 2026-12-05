import { ChangeSet } from '../shared/change-set.js';
import type { TournamentRead } from './tournament-reader.js';

/**
 * Puts the tournament record unchanged but for `updatedAt` (spec 4b §4.2): an entry change moves the tournament
 * version, so views and caches see it, and two entry changes decided from one snapshot conflict on it. A fixture
 * play (start, record, void) puts it too, so an undo draw or a cancel decided before the play conflicts as well as
 * one committed after it (a read check alone would catch only the latter). Returns the
 * changes and the read as it is after the commit (the record at its new version).
 */
export function touchTournament(
  changes: ChangeSet,
  read: TournamentRead,
  now: number,
): { readonly changes: ChangeSet; readonly tournament: TournamentRead['tournament'] } {
  const { version, ...fields } = read.tournament;
  const touched = { ...fields, updatedAt: now };
  return {
    changes: changes.put('tournament', touched, version),
    tournament: { ...touched, version: version + 1 },
  };
}
