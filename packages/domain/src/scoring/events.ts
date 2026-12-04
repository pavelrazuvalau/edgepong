import type { DomainErrorOf } from '../shared/domain-error.js';
import type { Side } from '../shared/side.js';
import type { MatchOutcome } from './outcome.js';
import type { ResultErrorDetails } from './validate-result.js';

export type PointReason =
  | 'rally'
  | 'service-fault'
  | 'obstruction'
  | 'double-bounce'
  | 'volley'
  | 'penalty'
  | 'expedite-13-returns'
  | 'other';

/** Domain event payloads (spec §4.3 Events); the transport envelope is not seen by the fold. */
export type ScoreEvent =
  | {
      readonly type: 'match.started';
      readonly firstServer: Side;
      readonly sides: { readonly left: Side };
    }
  | {
      readonly type: 'point.won';
      readonly side: Side;
      readonly reason?: Exclude<PointReason, 'penalty'>;
    }
  | { readonly type: 'let.called'; readonly reason?: 'net-serve' | 'disturbance' | 'other' }
  | { readonly type: 'timeout.taken'; readonly side: Side | 'both' }
  | {
      readonly type: 'card.issued';
      readonly side: Side;
      readonly card: 'yellow' | 'yellow-red' | 'red';
      readonly note?: string;
    }
  | { readonly type: 'expedite.started'; readonly ballInPlay: boolean }
  | { readonly type: 'server.corrected'; readonly server: Side }
  | { readonly type: 'sides.swapped' }
  | { readonly type: 'event.undone' }
  | {
      readonly type: 'match.abandoned';
      readonly reason: 'retired' | 'walkover' | 'disqualified' | 'other';
      readonly winner?: Side;
    }
  | { readonly type: 'result.corrected'; readonly outcome: MatchOutcome; readonly reason: string };

export type ScoringErrorCode =
  | 'MATCH_NOT_STARTED'
  | 'MATCH_ALREADY_STARTED'
  | 'MATCH_FINISHED'
  | 'MATCH_SUSPENDED'
  | 'NOTHING_TO_UNDO'
  | 'UNDO_AFTER_CORRECTION'
  | 'TIMEOUT_ALREADY_TAKEN'
  | 'TIMEOUT_NOT_ALLOWED'
  | 'CARD_SEQUENCE_INVALID'
  | 'EXPEDITE_NOT_ALLOWED'
  | 'POINT_REASON_INVALID'
  | 'WINNER_REQUIRED'
  | 'RESULT_INVALID';

/** Codes with `details`; every other code carries none. */
interface DetailedScoringErrors {
  readonly POINT_REASON_INVALID: { readonly reason: string };
  readonly RESULT_INVALID: ResultErrorDetails;
}

export type ScoringErrorDetails = {
  readonly [C in ScoringErrorCode]: C extends keyof DetailedScoringErrors
    ? DetailedScoringErrors[C]
    : undefined;
};

/** A rejected event as a handler reports it, before the fold adds `atIndex`. */
export type ScoringFailure = DomainErrorOf<ScoringErrorDetails>;

/** `atIndex` = index of the first rejected event in the input log. */
export type ScoringError = ScoringFailure & { readonly atIndex: number };
