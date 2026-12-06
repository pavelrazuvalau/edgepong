import type { ScoreEvent } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { foldMatch, type InProgressState, type OverState } from '@edgepong/domain/scoring';
import {
  appError,
  type AppCoreError,
  type AppCoreErrorOf,
  type ValidationIssue,
} from '../shared/app-core-error.js';
import { canonicalJson } from '../shared/canonical-json.js';
import { StorageError, type StorageFailureReason } from '../shared/storage-error.js';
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
 * is fresh, in submitted order. A resent id must carry the stored payload (compared as canonical JSON): one that
 * differs is `VALIDATION_FAILED` at `events.<i>` with issue `conflicting-resend`, since the log is append-only
 * and the stored event stays. Whether a fresh id is stored under another match is the caller's lookup
 * (`matchEvent.byEventId`).
 */
export function splitBatch(
  stored: readonly MatchEventRecord[],
  submitted: readonly SubmittedEvent[],
): Result<{ readonly fresh: readonly FreshEvent[]; readonly acknowledged: number }, AppCoreError> {
  const known = new Map(stored.map((e) => [e.eventId as string, canonicalJson(e.event)]));
  const issues: ValidationIssue[] = [];
  const fresh: FreshEvent[] = [];
  for (const [index, e] of submitted.entries()) {
    const payload = known.get(e.eventId);
    if (payload === undefined) fresh.push({ ...e, index });
    else if (payload !== canonicalJson(e.event)) {
      issues.push({ path: `events.${index}`, issue: 'conflicting-resend' });
    }
  }
  if (issues.length > 0) return err(appError('VALIDATION_FAILED', { issues }));
  return ok({ fresh, acknowledged: submitted.length - fresh.length });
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
): Result<InProgressState | OverState, AppCoreErrorOf<'EVENT_REJECTED'>> {
  const folded = foldMatch(match.rules, [
    ...stored.map((e) => e.event),
    ...fresh.map((e) => e.event),
  ]);
  if (!folded.ok) {
    const rejected = fresh[folded.error.atIndex - stored.length];
    if (rejected === undefined) throw corrupted(match.id, folded.error.code);
    return err(appError('EVENT_REJECTED', { reason: folded.error.code, atIndex: rejected.index }));
  }
  if (folded.value.status === 'not-started') throw corrupted(match.id, 'log-not-started');
  return ok(folded.value);
}

const corrupted = (matchId: string, reason: StorageFailureReason) =>
  new StorageError('STORAGE_CORRUPTED', { kind: 'matchEvent', id: matchId, reason });
