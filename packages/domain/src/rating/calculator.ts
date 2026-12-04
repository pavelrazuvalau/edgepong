import type { DomainError } from '../shared/domain-error.js';
import type { MatchId, PlayerId } from '../shared/ids.js';
import type { Result } from '../shared/result.js';
import type { Side } from '../shared/side.js';

export interface RatedMatch {
  readonly matchId: MatchId;
  /** Epoch milliseconds. */
  readonly playedAt: number;
  readonly a: PlayerId;
  readonly b: PlayerId;
  readonly winner: Side;
}

export interface PlayerRating {
  readonly rating: number;
  readonly ratedMatches: number;
}

export interface RatingEntry {
  readonly matchId: MatchId;
  readonly playerId: PlayerId;
  readonly before: number;
  readonly after: number;
  readonly delta: number;
  readonly k: number;
}

/** A player's rating state before a recompute, or after it (`standings`). */
export interface StartingRating extends PlayerRating {
  readonly playerId: PlayerId;
}

export interface RecomputeInput<P> {
  readonly params: P;
  readonly start: readonly StartingRating[];
  readonly matches: readonly RatedMatch[];
}

export interface RecomputeOutput {
  readonly entries: readonly RatingEntry[];
  /** Sorted by `playerId` in code-unit order. */
  readonly standings: readonly StartingRating[];
}

export type RatingErrorCode = 'RATING_PARAMS_INVALID' | 'SAME_PLAYER';

export interface RatingCalculator<P> {
  readonly id: string;
  validateParams(input: unknown): Result<P, DomainError<RatingErrorCode>>;
  recompute(input: RecomputeInput<P>): Result<RecomputeOutput, DomainError<RatingErrorCode>>;
}
