import type { MatchOutcome } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { appError, type AppCoreError, type AppCoreErrorOf } from '../shared/app-core-error.js';
import type { ChangeSet, RecordDraft } from '../shared/change-set.js';
import type { CoreDeps } from '../shared/deps.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import type { Confirmation } from './confirmation.js';
import { foldBatch } from './fold-batch.js';
import { bumpMatchHistories } from './history.js';
import type { MatchRecord } from './match.record.js';
import { matchReader } from './match-reader.js';
import { newEventId, newEventRecordId } from './new-ids.js';

/** A checked correction of a match result (MT-4, TR-11). */
export interface Correction {
  /** The match as read (it is put with this version). */
  readonly match: MatchRecord;
  /** Judged against the match's rules by the caller. */
  readonly outcome: MatchOutcome;
  /** Kept in a live-mode match's log (`result.corrected`); null for a match entered after the fact. */
  readonly logReason: string | null;
  /** MT-7, resolved by the caller (`requireConfirmation`). */
  readonly confirmation: Confirmation | null;
  readonly now: number;
}

/**
 * Whether `match` can be corrected and the reason to keep: only an ended match (finished or abandoned; a live or
 * voided one is `MATCH_NOT_FINISHED`). The reason is kept only in a live-mode match's log, so it is required there
 * (`VALIDATION_FAILED` on `reason`) and dropped (null) for a match entered after the fact, which has no log.
 */
export function checkCorrectable(
  match: Pick<MatchRecord, 'id' | 'status' | 'mode'>,
  reason: string | null | undefined,
): Result<string | null, AppCoreError> {
  if (match.status === 'live' || match.status === 'voided') {
    return err(appError('MATCH_NOT_FINISHED', { matchId: match.id, status: match.status }));
  }
  if (match.mode !== 'live') return ok(null);
  if (reason === undefined || reason === null) {
    return err(
      appError('VALIDATION_FAILED', { issues: [{ path: 'reason', issue: 'invalid_type' }] }),
    );
  }
  return ok(reason);
}

/**
 * When a corrected match ended: its `endedAt`, kept by a correction; a match abandoned without an outcome has none
 * and ends at its last write. For a tournament match that is the abandonment (nothing else writes it); a league
 * match re-rated since (`matches.setRated`) ends at the re-rating.
 */
export const correctedEnd = (match: {
  readonly endedAt: number | null;
  readonly updatedAt: number;
}): number => match.endedAt ?? match.updatedAt;

/**
 * Adds the correction of `match` to `changes` (spec 4a §7, 4b §5.3): after the fact the outcome is replaced; a
 * live-mode match appends `result.corrected` to its log (ADR-0006: never rewritten) and stores the re-fold. The
 * match is put with its read version; the league watermark is bumped when the match counts for the rating before
 * or after, the tournament's when it is linked. Every expected failure is the caller's check (`checkCorrectable`,
 * the outcome against the rules), so what is left is corrupt data, thrown as `STORAGE_CORRUPTED`.
 */
export async function applyCorrection(
  tx: ReadTx,
  deps: Pick<CoreDeps, 'ids'>,
  changes: ChangeSet,
  correction: Correction,
): Promise<{ changes: ChangeSet; match: RecordDraft<'match'> }> {
  const { match, outcome, logReason, confirmation, now } = correction;
  const result =
    logReason !== null
      ? await appendCorrection(tx, deps, changes, { match, outcome, reason: logReason, now })
      : { changes, status: 'finished' as const, outcome };
  const { version, ...fields } = match;
  const corrected: RecordDraft<'match'> = {
    ...fields,
    status: result.status,
    outcome: result.outcome,
    // Kept: a correction changes the result, not when play ended.
    endedAt: result.outcome === null ? null : correctedEnd(match),
    confirmation,
    updatedAt: now,
  };
  const put = result.changes.put('match', corrected, version);
  const bumped = await bumpMatchHistories(tx, put, { before: match, after: corrected, now });
  return { changes: bumped, match: corrected };
}

/**
 * Appends `result.corrected` after the stored log and folds the whole log again (level 1, spec 4a §5.4). The
 * outcome is already judged against the rules and the match has ended, so a log that does not take the event
 * (none, or one suspended by a red card) is corrupt data: `STORAGE_CORRUPTED` with the domain code as `reason`,
 * never `EVENT_REJECTED`, which names an event the caller submitted.
 */
async function appendCorrection(
  tx: ReadTx,
  deps: Pick<CoreDeps, 'ids'>,
  changes: ChangeSet,
  correction: {
    readonly match: MatchRecord;
    readonly outcome: MatchOutcome;
    readonly reason: string;
    readonly now: number;
  },
): Promise<{
  readonly changes: ChangeSet;
  readonly status: MatchRecord['status'];
  readonly outcome: MatchOutcome;
}> {
  const { match, outcome, reason, now } = correction;
  const stored = await matchReader.events(tx, match.id);
  const event = { type: 'result.corrected', outcome, reason } as const;
  const eventId = newEventId(deps);
  const state = foldBatch(match, stored, [{ eventId, event, index: 0 }]);
  if (!state.ok) throw corrupted(match.id, state.error);
  if (state.value.status === 'in-progress' || state.value.outcome === null) {
    throw new TypeError(`match ${match.id}: result.corrected must end the match with an outcome`);
  }
  const appended = changes.put(
    'matchEvent',
    {
      id: newEventRecordId(deps),
      matchId: match.id,
      seq: stored.length + 1,
      eventId,
      event,
      recordedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    null,
  );
  return { changes: appended, status: state.value.status, outcome: state.value.outcome };
}

/** A `result.corrected` the stored log does not take (see `appendCorrection`). */
const corrupted = (matchId: string, error: AppCoreErrorOf<'EVENT_REJECTED'>) =>
  new StorageError('STORAGE_CORRUPTED', {
    kind: 'matchEvent',
    id: matchId,
    reason: error.details.reason,
  });
