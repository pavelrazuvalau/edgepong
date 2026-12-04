import type { Side } from '../shared/side.js';
import type { GameScore, MatchOutcome } from './outcome.js';
import type { MatchRules } from './rules.js';

export interface CardStatus {
  readonly warned: boolean;
  readonly yellowReds: 0 | 1 | 2;
  readonly penaltyPointsAwarded: number;
}

/** Fields every status shares. */
interface MatchStateBase {
  readonly rules: MatchRules;
  /** Completed games. */
  readonly games: readonly GameScore[];
  /** Score of the game in play. */
  readonly current: GameScore;
  readonly gamesWon: Readonly<Record<Side, number>>;
  /** Side that wins the current game with the next point. */
  readonly gamePoint: Side | null;
  /** `gamePoint` when that game would also win the match. */
  readonly matchPoint: Side | null;
  readonly isDecidingGame: boolean;
  readonly timeoutsUsed: Readonly<Record<Side, boolean>>;
  readonly cards: Readonly<Record<Side, CardStatus>>;
  /** Side shown a red card: play is suspended until the referee decides. */
  readonly suspendedBy: Side | null;
  readonly expedite: boolean;
}

/** Before `match.started`: nobody serves, ends are not chosen. */
export interface NotStartedState extends MatchStateBase {
  readonly status: 'not-started';
  readonly server: null;
  readonly receiver: null;
  readonly leftEnd: null;
  readonly winner: null;
  readonly outcome: null;
}

export interface InProgressState extends MatchStateBase {
  readonly status: 'in-progress';
  readonly server: Side;
  readonly receiver: Side;
  /** Who is at the left end. */
  readonly leftEnd: Side;
  readonly winner: null;
  readonly outcome: null;
}

/** Nobody serves once the match is over; `leftEnd` keeps its last value (null after a walkover before the start). */
interface OverStateBase extends MatchStateBase {
  readonly server: null;
  readonly receiver: null;
  readonly leftEnd: Side | null;
}

/** Won on points, or decided by `result.corrected`. */
export interface FinishedState extends OverStateBase {
  readonly status: 'finished';
  readonly winner: Side;
  readonly outcome: MatchOutcome;
}

/**
 * Ended by `match.abandoned`: retired, walkover or disqualified carry a winner and an outcome;
 * reason `other` carries neither.
 */
export type AbandonedState = OverStateBase & { readonly status: 'abandoned' } & (
    | { readonly winner: Side; readonly outcome: MatchOutcome }
    | { readonly winner: null; readonly outcome: null }
  );

export type OverState = FinishedState | AbandonedState;

/** Public view of a folded match (spec §4.3 Derived state), narrowed by `status`. */
export type MatchState = NotStartedState | InProgressState | OverState;

export type MatchStatus = MatchState['status'];
