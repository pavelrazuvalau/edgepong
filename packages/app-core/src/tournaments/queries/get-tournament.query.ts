import { TournamentIdInput, type TournamentView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { appError } from '../../shared/app-core-error.js';
import { defineQuery } from '../../shared/use-case.js';
import { projectFor } from '../project.js';
import { readTournament } from '../tournament-reader.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.get` (spec 4b §5.5): the view of a tournament, projected from its stored entries and linked matches
 * on every read (never stored). Corrupt stored data throws `STORAGE_CORRUPTED`.
 */
export const getTournament = defineQuery<TournamentIdInput, TournamentView>(
  'tournaments.get',
  TournamentIdInput,
  async (deps, _ctx, input) => {
    const read = await deps.store.read((tx) => readTournament(tx, input.tournamentId));
    if (read === undefined) {
      return err(appError('TOURNAMENT_NOT_FOUND', { tournamentId: input.tournamentId }));
    }
    return ok(toTournamentView(read, projectFor(read)));
  },
);
