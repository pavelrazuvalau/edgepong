import type { Side } from '../shared/side.js';
import type { GameScore, MatchOutcome } from './outcome.js';
import type { MatchRules } from './rules.js';

export interface CardStatus {
  readonly warned: boolean;
  readonly yellowReds: 0 | 1 | 2;
  readonly penaltyPointsAwarded: number;
}

export type MatchStatus = 'not-started' | 'in-progress' | 'finished' | 'abandoned';

/** Public view of a folded match (spec §4.3 Derived state). */
export interface MatchState {
  readonly rules: MatchRules;
  readonly status: MatchStatus;
  /** Completed games. */
  readonly games: readonly GameScore[];
  /** Score of the game in play. */
  readonly current: GameScore;
  readonly gamesWon: Readonly<Record<Side, number>>;
  /** `server` and `receiver` are null before the start and once the match is over (finished or abandoned). */
  readonly server: Side | null;
  readonly receiver: Side | null;
  /** Who is at the left end; keeps its last value when the match is over. */
  readonly leftEnd: Side | null;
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
  readonly winner: Side | null;
  readonly outcome: MatchOutcome | null;
}
