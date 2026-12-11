import type { AppCoreError } from '@edgepong/app-core';
import type { MatchView, ScoreEvent } from '@edgepong/contracts';
import type { Result, Side } from '@edgepong/domain';
import type { OverState } from '@edgepong/domain/scoring';
import type { ScoreEditError, ScoreEditTarget } from '../../../entities/match';

/** The event that would end the match, held on screen until the result is confirmed (MT-7, spec §7.3). */
export interface PendingDecision {
  readonly event: ScoreEvent;
  /** The state the match ends in with it, by the domain's fold: finished, or abandoned. */
  readonly final: OverState;
}

/**
 * The core refused a batch of the edit: `applied` of the `total` points were stored before it (the view shows them),
 * `error` is the refusal (also in `ScorerSession.error`).
 */
export interface EditRefused {
  readonly kind: 'rejected';
  readonly applied: number;
  readonly total: number;
  readonly error: AppCoreError;
}

/**
 * The core threw on a batch of the edit (a `StorageError`: the device's storage failed): `applied` of the `total`
 * points were stored before it (the view shows them). `thrown` is not reported yet: the caller reports it.
 */
export interface EditThrew {
  readonly kind: 'threw';
  readonly applied: number;
  readonly total: number;
  readonly thrown: unknown;
}

/** `not-live`: no match in play to edit (not loaded, over, or a decision held). */
export type ApplyEditError = ScoreEditError | 'not-live' | EditRefused | EditThrew;

export interface ScorerSession {
  /** The match as the core last returned it; null until it is loaded. */
  readonly view: MatchView | null;
  readonly pending: PendingDecision | null;
  /** The last refusal of the core; cleared by the next accepted append. The view stays as it was. */
  readonly error: AppCoreError | null;
  /**
   * A let this session stored stands (not undone). A let is a rally (Law 2.5) that leaves no trace in the folded
   * state, so at 0 : 0 it alone tells that the match has been played (no Walkover). A let stored before the session
   * opened is folded into its opening state and not seen (audit D13).
   */
  readonly letCalled: boolean;
  point(side: Side): Promise<void>;
  undo(): Promise<void>;
  referee(event: ScoreEvent): Promise<void>;
  /**
   * Appends the edit in batches; a batch refused part-way leaves the earlier ones stored (`EditRefused`), and so
   * does a batch that throws (a storage failure: `EditThrew`, which the caller reports and shows).
   */
  applyEdit(target: ScoreEditTarget): Promise<Result<void, ApplyEditError>>;
  /**
   * Sends the held event with the MT-7 confirmation; on a refusal the event stays held and `error` is set. With
   * nothing held: `ok` after this session's own confirm, `MATCH_NOT_LIVE` for a match opened already over, else
   * `MATCH_NOT_FINISHED`. A throw rejects: the caller (the summary) reports and shows it.
   */
  confirm(): Promise<Result<{ matchId: string }, AppCoreError>>;
  /** Drops the held event (it was never stored) and returns to scoring. */
  backToScoring(): void;
}
