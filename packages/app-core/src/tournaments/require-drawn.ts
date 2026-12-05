import { err, ok, type Result } from '@edgepong/domain';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import type { ReadTx } from '../shared/store.js';
import { readTournament, type TournamentRead } from './tournament-reader.js';

/**
 * The read of a drawn tournament (spec 4b §5.1: undo draw, cancel and play need one), or
 * `TOURNAMENT_NOT_FOUND` / `TOURNAMENT_NOT_DRAWN` with its status (a draft, or cancelled).
 */
export async function requireDrawn(
  tx: ReadTx,
  tournamentId: string,
): Promise<Result<TournamentRead, AppCoreError>> {
  const read = await readTournament(tx, tournamentId);
  if (read === undefined) return err(appError('TOURNAMENT_NOT_FOUND', { tournamentId }));
  const { status } = read.tournament;
  return status === 'drawn'
    ? ok(read)
    : err(appError('TOURNAMENT_NOT_DRAWN', { tournamentId, status }));
}
