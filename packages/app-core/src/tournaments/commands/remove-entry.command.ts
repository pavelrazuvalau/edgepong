import { TournamentEntryInput, type TournamentView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { requireDraft } from '../require-draft.js';
import { touchTournament } from '../touch-tournament.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.removeEntry` (TR-2): takes a player out of a draft; the tournament record is put too (spec 4b
 * §4.2). Organizer only from Phase 8 (LG-3, ADR-0009); any actor in local mode.
 */
export const removeEntry = defineCommand<TournamentEntryInput, TournamentView>(
  'tournaments.removeEntry',
  TournamentEntryInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDraft(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const entry = read.entries.find((e) => e.playerId === input.playerId);
      if (entry === undefined) return err(appError('NOT_ENTERED', input));

      const touched = touchTournament(
        ChangeSet.empty.remove('tournamentEntry', entry.id, entry.version),
        read,
        deps.clock.now(),
      );
      const after = {
        ...read,
        tournament: touched.tournament,
        entries: read.entries.filter((e) => e.id !== entry.id),
      };
      return ok({ changes: touched.changes, value: toTournamentView(after, null), events: [] });
    }),
);
