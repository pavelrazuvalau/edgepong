import { TournamentIdInput, type TournamentView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { tournamentMatchPort } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { requireDrawn } from '../require-drawn.js';
import type { TournamentRead } from '../tournament-reader.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.undoDraw` (spec 4b §5.1, owner's option C): a drawn tournament becomes a draft again — `draw` and
 * every seed cleared — only while it has no linked match at all: a voided or deleted one counts too
 * (`TOURNAMENT_HAS_MATCHES` with their number), since its record names a fixture of this draw. A withdrawal
 * (possible without any match) is cleared with the seeds: a draft entry is never withdrawn (the record's rule);
 * the organizer may remove the entry in the draft. The tournament record is put, so a command decided from the
 * drawn snapshot conflicts.
 */
export const undoDraw = defineCommand<TournamentIdInput, TournamentView>(
  'tournaments.undoDraw',
  TournamentIdInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDrawn(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const { tournament } = read;
      const ever = await tournamentMatchPort.everLinked(tx, tournament.id);
      if (ever.length > 0) {
        return err(
          appError('TOURNAMENT_HAS_MATCHES', {
            tournamentId: tournament.id,
            matchCount: ever.length,
          }),
        );
      }

      const now = deps.clock.now();
      let changes = ChangeSet.empty;
      const entries = read.entries.map(({ version, ...e }) => {
        const undone = { ...e, seed: null, withdrawnAt: null, updatedAt: now };
        changes = changes.put('tournamentEntry', undone, version);
        return { ...undone, version: version + 1 };
      });
      const { version, ...fields } = tournament;
      const draft = { ...fields, status: 'draft', draw: null, updatedAt: now } as const;
      changes = changes.put('tournament', draft, version);

      const after: TournamentRead = {
        ...read,
        tournament: { ...draft, version: version + 1 },
        entries,
      };
      return ok({
        changes,
        value: toTournamentView(after, null),
        events: [],
        log: [
          {
            event: 'tournament.draw_undone',
            fields: { tournamentId: tournament.id, leagueId: tournament.leagueId },
          },
        ],
      });
    }),
);
