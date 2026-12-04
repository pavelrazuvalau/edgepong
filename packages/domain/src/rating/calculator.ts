import type { DomainErrorOf } from '../shared/domain-error.js';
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

export type RatingErrorDetails = {
  /** `field` = the first invalid params field, or `params` when the input is not an object. */
  readonly RATING_PARAMS_INVALID: { readonly field: string };
  /** A match with the same player on both sides. */
  readonly SAME_PLAYER: { readonly matchId: MatchId };
  /**
   * A starting rating that cannot start a recompute: `playerId` listed twice, or a `rating` / `ratedMatches` that
   * is not an integer (`ratedMatches` also not negative). Ratings are integers (PRD §4.3).
   */
  readonly START_INVALID: {
    readonly playerId: PlayerId;
    readonly field: 'playerId' | 'rating' | 'ratedMatches';
  };
};

export type RatingErrorCode = keyof RatingErrorDetails;
export type RatingError = DomainErrorOf<RatingErrorDetails>;

export interface RatingCalculator<P> {
  readonly id: string;
  validateParams(input: unknown): Result<P, RatingError>;
  recompute(input: RecomputeInput<P>): Result<RecomputeOutput, RatingError>;
}
