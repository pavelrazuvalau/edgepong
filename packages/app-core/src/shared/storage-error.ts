import type { ErrorCode } from '@edgepong/contracts';
import type { RatingErrorCode } from '@edgepong/domain/rating';
import type { ScoringErrorCode } from '@edgepong/domain/scoring';
import type { TournamentErrorCode } from '@edgepong/domain/tournament';
import type { RecordKind } from './records.js';

export type StorageErrorCode = Extract<ErrorCode, `STORAGE_${string}`>;

/**
 * Why a store failed: the closed set of `StorageError` reasons, so a log line maps to one known situation (07 §2).
 * `STORAGE_CORRUPTED`: a record fails its schema (`invalid-record`), names a missing one (`dangling-reference`),
 * takes a key or unique index key another record of `Store.replaceAll` holds (`duplicate-key`),
 * the database lacks a store or index the code expects (`schema-mismatch`), a stored match log does not fold
 * (`log-not-started`, `live-log-ended`, or the domain's `ScoringErrorCode`), or the rating projection or its
 * inputs are inconsistent (`not-in-rated-history`, `no-rating-entries`, a `RatingErrorCode`, `UNKNOWN_STRATEGY`),
 * or a tournament's stored plan, entries and linked results do not project (a `TournamentErrorCode`).
 * `STORAGE_UNAVAILABLE`: the backend cannot be opened or used (the IndexedDB store's reasons).
 */
export type StorageFailureReason =
  | 'invalid-record'
  | 'dangling-reference'
  | 'duplicate-key'
  | 'schema-mismatch'
  | 'log-not-started'
  | 'live-log-ended'
  | 'not-in-rated-history'
  | 'no-rating-entries'
  | ScoringErrorCode
  | RatingErrorCode
  | 'UNKNOWN_STRATEGY'
  | TournamentErrorCode
  | 'no-indexeddb'
  | 'open-failed'
  | 'blocked'
  | 'migration-failed'
  | 'closed'
  | 'version-change'
  | 'closed-by-browser'
  | 'transaction-failed'
  | 'transaction-inactive'
  | 'transaction-aborted'
  | 'transaction-finished'
  | 'request-failed'
  | 'abort-failed';

/**
 * What a `StorageError` names: the record (`kind`, `id`), the `reason`, for a schema version problem the
 * migration `version` that failed or the `supported` version, and for a tournament that does not project the
 * domain error's `fixtureId` / `stageId` when it has them. Ids and codes only, never values read or written.
 */
export interface StorageErrorDetails {
  readonly kind?: RecordKind;
  readonly id?: string;
  readonly reason?: StorageFailureReason;
  readonly version?: number;
  readonly supported?: number;
  readonly fixtureId?: string;
  readonly stageId?: string;
}

/**
 * An infrastructure failure of a store: thrown, never returned, never caught by the core (spec 4a §4.2). The
 * client and the server's exception filter map `code` to the catalog. `options.cause` keeps the original error.
 */
export class StorageError extends Error {
  override readonly name = 'StorageError';
  readonly code: StorageErrorCode;
  readonly details: StorageErrorDetails;

  constructor(code: StorageErrorCode, details: StorageErrorDetails, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
    this.details = details;
  }
}
