import { err, ok, type Result } from '@edgepong/domain';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import type { ReadTx } from '../shared/store.js';
import type { MatchRecord } from './match.record.js';
import { matchReader } from './match-reader.js';

/** The match a command changes: `MATCH_NOT_FOUND` when unknown, `MATCH_DELETED` once deleted. */
export async function requireMatch(
  tx: ReadTx,
  matchId: string,
): Promise<Result<MatchRecord, AppCoreError>> {
  const match = await matchReader.get(tx, matchId);
  if (match === undefined) return err(appError('MATCH_NOT_FOUND', { matchId }));
  if (match.deletedAt !== null) return err(appError('MATCH_DELETED', { matchId }));
  return ok(match);
}

/**
 * A match a 4a command may change directly: as `requireMatch`, and not linked to a tournament fixture (spec 4b
 * §5.2, TR-11: a tournament match, voided ones included, is corrected, deleted or re-rated only through its
 * tournament) — else `MATCH_MANAGED_BY_TOURNAMENT`, before any other check.
 */
export async function requireLeagueMatch(
  tx: ReadTx,
  matchId: string,
): Promise<Result<MatchRecord, AppCoreError>> {
  const found = await requireMatch(tx, matchId);
  if (!found.ok || found.value.tournament === null) return found;
  const { tournamentId } = found.value.tournament;
  return err(appError('MATCH_MANAGED_BY_TOURNAMENT', { matchId, tournamentId }));
}
