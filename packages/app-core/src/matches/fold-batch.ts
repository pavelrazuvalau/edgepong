import type { ScoreEvent } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { foldMatch, type InProgressState, type OverState } from '@edgepong/domain/scoring';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import { StorageError } from '../shared/storage-error.js';
import type { MatchEventRecord } from './match-event.record.js';
import type { MatchRecord } from './match.record.js';

export interface SubmittedEvent {
  readonly eventId: string;
  readonly event: ScoreEvent;
}

/** A submitted event that is not stored yet, with its index in the submitted batch. */
export interface FreshEvent extends SubmittedEvent {
  readonly index: number;
}

/**
 * Splits a batch by `eventId`: an id already in the match's log is acknowledged (a retried batch), the rest
 * is fresh, in submitted order. The acknowledgement goes by `eventId` alone: a resent id whose payload differs
 * from the stored event is still acknowledged, and the stored event stays (the log is append-only).
 */
export function splitBatch(
  stored: readonly MatchEventRecord[],
  submitted: readonly SubmittedEvent[],
): { readonly fresh: readonly FreshEvent[]; readonly acknowledged: number } {
  const known = new Set<string>(stored.map((e) => e.eventId));
  const fresh = submitted.flatMap((e, index) => (known.has(e.eventId) ? [] : [{ ...e, index }]));
  return { fresh, acknowledged: submitted.length - fresh.length };
}

/**
 * Folds the stored log followed by the fresh events (ADR-0006: the log is the truth). A rejected fresh event is
 * `EVENT_REJECTED` with its index in the submitted batch; a rejection inside the stored log, or a log that is
 * not started, is corrupt data and throws `STORAGE_CORRUPTED`.
 */
export function foldBatch(
  match: Pick<MatchRecord, 'id' | 'rules'>,
  stored: readonly MatchEventRecord[],
  fresh: readonly FreshEvent[],
): Result<InProgressState | OverState, AppCoreError> {
  const folded = foldMatch(match.rules, [
    ...stored.map((e) => e.event),
    ...fresh.map((e) => e.event),
  ]);
  if (!folded.ok) {
    const rejected = fresh[folded.error.atIndex - stored.length];
    if (rejected === undefined) throw corrupted(match.id, folded.error.code);
    return err(appError('EVENT_REJECTED', { reason: folded.error.code, atIndex: rejected.index }));
  }
  if (folded.value.status === 'not-started') throw corrupted(match.id, 'not started');
  return ok(folded.value);
}

const corrupted = (matchId: string, reason: string) =>
  new StorageError('STORAGE_CORRUPTED', { kind: 'matchEvent', id: matchId, reason });
