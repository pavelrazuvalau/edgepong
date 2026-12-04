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
