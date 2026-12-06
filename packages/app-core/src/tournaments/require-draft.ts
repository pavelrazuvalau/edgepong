import { err, ok, type Result } from '@edgepong/domain';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import type { ReadTx } from '../shared/store.js';
import { readTournament, type TournamentRead } from './tournament-reader.js';

/**
 * The read of a draft tournament (spec 4b §5.1: only a draft's settings, plan and entries change), or
 * `TOURNAMENT_NOT_FOUND` / `TOURNAMENT_NOT_DRAFT` with its status.
 */
export async function requireDraft(
  tx: ReadTx,
  tournamentId: string,
): Promise<Result<TournamentRead, AppCoreError>> {
  const read = await readTournament(tx, tournamentId);
  if (read === undefined) return err(appError('TOURNAMENT_NOT_FOUND', { tournamentId }));
  const { status } = read.tournament;
  return status === 'draft'
    ? ok(read)
    : err(appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status }));
}
