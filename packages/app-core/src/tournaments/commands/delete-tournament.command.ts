import { TournamentIdInput } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { requireDraft } from '../require-draft.js';

/**
 * `tournaments.delete` (spec 4b §5.1): a draft goes with its entries. A draft has no linked match (the draw is
 * undone only while none exists), so nothing else refers to it.
 */
export const deleteTournament = defineCommand<TournamentIdInput, void>(
  'tournaments.delete',
  TournamentIdInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDraft(tx, input.tournamentId);
      if (!found.ok) return found;
      const { tournament, entries } = found.value;
      const changes = entries.reduce(
        (set, e) => set.remove('tournamentEntry', e.id, e.version),
        ChangeSet.empty,
      );
      return ok({
        changes: changes.remove('tournament', tournament.id, tournament.version),
        value: undefined,
        events: [],
      });
    }),
);
