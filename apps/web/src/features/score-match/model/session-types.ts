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

/** `not-live`: no match in play to edit (not loaded, over, or a decision held); `rejected`: see `error`. */
export type ApplyEditError = ScoreEditError | 'not-live' | 'rejected';

export interface ScorerSession {
  /** The match as the core last returned it; null until it is loaded. */
  readonly view: MatchView | null;
  readonly pending: PendingDecision | null;
  /** The last refusal of the core; cleared by the next accepted append. The view stays as it was. */
  readonly error: AppCoreError | null;
  point(side: Side): Promise<void>;
  undo(): Promise<void>;
  referee(event: ScoreEvent): Promise<void>;
  /** Appends the edit in batches; a batch refused part-way leaves the earlier ones stored → `'rejected'`. */
  applyEdit(target: ScoreEditTarget): Promise<Result<void, ApplyEditError>>;
  /**
   * Sends the held event with the MT-7 confirmation; on a refusal the event stays held and `error` is set. With
   * nothing held on a live match: `MATCH_NOT_FINISHED`.
   */
  confirm(): Promise<Result<{ matchId: string }, AppCoreError>>;
  /** Drops the held event (it was never stored) and returns to scoring. */
  backToScoring(): void;
}
