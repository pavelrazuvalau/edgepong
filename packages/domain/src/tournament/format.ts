import type { DomainError } from '../shared/domain-error.js';
import type { RandomSource } from '../shared/random.js';
import type { Result } from '../shared/result.js';
import type { MatchOutcome } from '../scoring/index.js';
import type { EntryId, FixtureId, StageId } from './ids.js';

export interface SeededEntry {
  entryId: EntryId;
  /** 1 = top seed. */
  seed: number;
  separationKey?: string;
}

export type FixtureStatus = 'waiting' | 'ready' | 'bye' | 'done';

export interface Fixture {
  id: FixtureId;
  stageId: StageId;
  round: number;
  groupId?: string;
  a: EntryId | null;
  b: EntryId | null;
  status: FixtureStatus;
  outcome?: MatchOutcome;
}

export interface FixtureResult {
  fixtureId: FixtureId;
  outcome: MatchOutcome;
}

export type TiebreakCriterion = 'matchPoints' | 'headToHead' | 'gameRatio' | 'pointRatio' | 'lot';

export interface Standing {
  entryId: EntryId;
  rank: number;
  groupId?: string;
  /** Matches with a result; walkovers, retirements and disqualifications count as played. */
  played: number;
  /** Matches won, walkovers included. */
  won: number;
  /** Matches lost, walkovers included. */
  lost: number;
  matchPoints: number;
  gamesWon: number;
  gamesLost: number;
  pointsWon: number;
  pointsLost: number;
  decidedBy: TiebreakCriterion | null;
}

export type TournamentErrorCode =
  | 'CONFIG_INVALID'
  | 'UNKNOWN_FIXTURE'
  | 'FIXTURE_NOT_READY'
  | 'DUPLICATE_RESULT'
  | 'RESULT_INVALID'
  | 'ENTRIES_INVALID'
  | 'PLAN_INVALID'
  | 'UNKNOWN_STRATEGY';

export type TournamentError = DomainError<TournamentErrorCode>;

/** Placeholder entry for a stage whose participants are not yet known. */
export interface Slot {
  id: EntryId;
  seed: number;
  separationKey?: string;
}

export interface TournamentFormat<Config, State> {
  readonly id: string;
  validateConfig(input: unknown): Result<Config, TournamentError>;
  initialize(
    stageId: StageId,
    entries: readonly SeededEntry[],
    config: Config,
    random: RandomSource,
  ): Result<State, TournamentError>;
  /** All known fixtures, with status. */
  fixtures(state: State): readonly Fixture[];
  /** Both sides known, no result yet. */
  pendingFixtures(state: State): readonly Fixture[];
  /** Rejects an outcome that is invalid under the stage's `rules` with `RESULT_INVALID`. */
  applyResult(state: State, result: FixtureResult): Result<State, TournamentError>;
  standings(state: State): readonly Standing[];
  isComplete(state: State): boolean;
  readonly advancement?: {
    /**
     * Optional plan check: whether the stage, as configured, was scheduled for `count`
     * qualifiers per group (round-robin: `qualifiersPerGroup`, which fixes the Reg 3.7.5.5
     * last-round pairing). `false` makes the plan `PLAN_INVALID { reason: 'advance-count' }`.
     */
    accepts?(config: Config, count: number): boolean;
    slots(state: State, count: number): readonly Slot[];
    resolve(state: State, slot: Slot): EntryId | null;
  };
}

/** Registry element type: formats are stored with erased Config/State. */
export type AnyTournamentFormat = TournamentFormat<unknown, unknown>;
