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
  /**
   * Projection only (`projectTournament`): where side A's entry comes from when it is a slot of
   * the stage before ("1st of group g2"), so a bracket can label a side that is not filled yet.
   * Set from the draw on, also once the slot is filled, and on a later round for the slot entry
   * that got there; absent for a real entry and for a side still waiting for an earlier match.
   */
  aSlot?: SlotSource;
  /** As `aSlot`, for side B. */
  bSlot?: SlotSource;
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

/**
 * Where a slot's entry comes from: the entry at `position` (1 = first) of the source stage —
 * within group `groupId` when that stage has groups (round-robin: always).
 */
export interface SlotSource {
  stageId: StageId;
  groupId?: string;
  position: number;
}

/** Placeholder entry for a stage whose participants are not yet known. */
export interface Slot {
  /** Opaque, unique within the tournament; read `source` instead of parsing it. */
  id: EntryId;
  seed: number;
  separationKey?: string;
  source: SlotSource;
}

/**
 * A draw level the format left out: `separation` (level 1 = a key's 1st/2nd in different halves,
 * 2 = its 1st–4th in different quarters), `firstRound` (no two entries of a key in one round-1
 * match; level = log2 of the draw size) or `byes` (spread evenly at level 1 = halves, 2 =
 * quarters, 3 = eighths, …). `reason`: `impossible` — proven that no draw keeps it together with
 * the levels kept before it; `budget` — every bounded search ran out first, so a draw keeping it
 * may exist (nothing is proven).
 */
export interface DrawRelaxation {
  kind: 'separation' | 'firstRound' | 'byes';
  level: number;
  reason: 'impossible' | 'budget';
}

/** How a drawn stage's draw departs from its rules; `relaxed` is empty when every level held. */
export interface DrawNotes {
  relaxed: readonly DrawRelaxation[];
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
  /** Formats with a draw: which draw levels were relaxed and why (shown on the projection). */
  drawNotes?(state: State): DrawNotes;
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
