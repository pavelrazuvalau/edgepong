import { TournamentEntryInput, type TournamentView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { projectFor } from '../project.js';
import { requireDrawn } from '../require-drawn.js';
import { touchTournament } from '../touch-tournament.js';
import type { TournamentRead } from '../tournament-reader.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.withdraw` (TR-10, spec 4b §5.4, owner's option A): an entry of a drawn tournament withdraws at the
 * time of the command (`withdrawnAt`). No match is written: the domain derives a walkover for the other side of
 * every later fixture of the entry (never rated), so knockout fixtures it would reach later are covered too. A live
 * match of the entry is not touched — it holds its fixture until it ends or is voided, then the derivation applies.
 * The tournament record is put too (spec 4b §4.2), so the view version moves, and a play or another entry change
 * decided from the same snapshot conflicts. A withdrawal cannot be undone in 4b.
 */
export const withdrawEntry = defineCommand<TournamentEntryInput, TournamentView>(
  'tournaments.withdraw',
  TournamentEntryInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDrawn(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const { tournamentId, playerId } = input;
      const entry = read.entries.find((e) => e.playerId === playerId);
      if (entry === undefined) return err(appError('NOT_ENTERED', { tournamentId, playerId }));
      if (entry.withdrawnAt !== null) {
        return err(appError('ALREADY_WITHDRAWN', { tournamentId, playerId }));
      }

      const now = deps.clock.now();
      const { version, ...fields } = entry;
      const withdrawn = { ...fields, withdrawnAt: now, updatedAt: now };
      const touched = touchTournament(
        ChangeSet.empty.put('tournamentEntry', withdrawn, version),
        read,
        now,
      );
      const after: TournamentRead = {
        ...read,
        tournament: touched.tournament,
        entries: read.entries.map((e) =>
          e.id === entry.id ? { ...withdrawn, version: version + 1 } : e,
        ),
      };
      return ok({
        changes: touched.changes,
        value: toTournamentView(after, projectFor(after)),
        events: [],
        log: [{ event: 'tournament.withdrawal', fields: { tournamentId, playerId } }],
      });
    }),
);
