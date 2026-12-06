import type { DomainErrorOf } from '../shared/domain-error.js';
import type { RandomSource } from '../shared/random.js';
import type { Result } from '../shared/result.js';
import type { MatchOutcome, MatchRules, ResultProblem } from '../scoring/index.js';
import type { EntryId, FixtureId, StageId } from './ids.js';

export interface SeededEntry {
  readonly entryId: EntryId;
  /** 1 = top seed. */
  readonly seed: number;
  readonly separationKey?: string;
}

export type FixtureStatus = 'waiting' | 'ready' | 'bye' | 'done';

export interface Fixture {
  readonly id: FixtureId;
  readonly stageId: StageId;
  readonly round: number;
  readonly groupId?: string;
  readonly a: EntryId | null;
  readonly b: EntryId | null;
  /**
   * Projection only (`projectTournament`): where side A's entry comes from when it is a slot of
   * the stage before ("1st of group g2"), so a bracket can label a side that is not filled yet.
   * Set from the draw on, also once the slot is filled, and on a later round for the slot entry
   * that got there; absent for a real entry and for a side still waiting for an earlier match.
   */
  readonly aSlot?: SlotSource;
  /** As `aSlot`, for side B. */
  readonly bSlot?: SlotSource;
  readonly status: FixtureStatus;
  readonly outcome?: MatchOutcome;
  /**
   * Projection only: `outcome` is a walkover derived because a side withdrew (TR-10,
   * `ProjectionInput.withdrawn`), not a recorded match — nothing to rate or to void.
   */
  readonly derived?: true;
}

export interface FixtureResult {
  readonly fixtureId: FixtureId;
  readonly outcome: MatchOutcome;
}

export type TiebreakCriterion = 'matchPoints' | 'headToHead' | 'gameRatio' | 'pointRatio' | 'lot';

export interface Standing {
  readonly entryId: EntryId;
  readonly rank: number;
  readonly groupId?: string;
  /** Matches with a result; walkovers, retirements and disqualifications count as played. */
  readonly played: number;
  /** Matches won, walkovers included. */
  readonly won: number;
  /** Matches lost, walkovers included. */
  readonly lost: number;
  readonly matchPoints: number;
  readonly gamesWon: number;
  readonly gamesLost: number;
  readonly pointsWon: number;
  readonly pointsLost: number;
  readonly decidedBy: TiebreakCriterion | null;
  /**
   * The row's place was drawn by lot (`decidedBy === 'lot'`) while its group still has a fixture
   * without a result, so a later result may change it. Always `false` for a format without lots.
   */
  readonly provisional: boolean;
}

/** `reason` of `PLAN_INVALID` (`validatePlan`). */
export type PlanInvalidReason =
  | 'empty'
  | 'duplicate-stage'
  | 'stage-id'
  | 'unknown-format'
  | 'config'
  | 'advance-missing'
  | 'advance-not-supported'
  | 'advance-on-last'
  | 'advance-invalid'
  | 'advance-count';

/** Set by the pipeline on a format's `initialize` error: the stage that refused its entries or config. */
type InStage = { readonly stageId?: StageId };

/** `details` of each tournament error code. */
export type TournamentErrorDetails = {
  /**
   * `field` = the first invalid config field (`rules.<field>` for the match rules, `config` when
   * the value is no object). Round-robin's `initialize` adds `smallestGroup` when
   * `qualifiersPerGroup` does not fit it.
   */
  readonly CONFIG_INVALID: { readonly field: string; readonly smallestGroup?: number } & InStage;
  readonly UNKNOWN_FIXTURE: { readonly fixtureId: FixtureId };
  readonly FIXTURE_NOT_READY: {
    readonly fixtureId: FixtureId;
    readonly status: Exclude<FixtureStatus, 'ready'>;
  };
  readonly DUPLICATE_RESULT: { readonly fixtureId: FixtureId };
  /** Scoring's `game` / `problem` (`validateOutcome`) for the fixture's result. */
  readonly RESULT_INVALID: {
    readonly fixtureId: FixtureId;
    readonly game: number;
    readonly problem: ResultProblem;
  };
  /**
   * Why the entries cannot be drawn, by `reason`: a duplicate entry id (`duplicate-entry`) or
   * seed (`duplicate-seed`), too few entries for the stage (`too-few`; `groupCount` for
   * round-robin), or a manual seeding order that lists `entryId` twice (`order-repeats`), names
   * one not entered (`order-not-entered`) or leaves an entered one out (`order-missing`) — the
   * last two are judged by the caller that knows the field (app-core).
   */
  readonly ENTRIES_INVALID: (
    | { readonly reason: 'duplicate-entry' }
    | { readonly reason: 'duplicate-seed'; readonly seed: number }
    | { readonly reason: 'too-few'; readonly entries: number; readonly groupCount?: number }
    | {
        readonly reason: 'order-repeats' | 'order-not-entered' | 'order-missing';
        readonly entryId: EntryId;
      }
  ) &
    InStage;
  /** `reason: 'empty'` (no stages) alone; every other reason names the stage. */
  readonly PLAN_INVALID:
    | { readonly reason: 'empty' }
    | {
        readonly stageId: StageId;
        readonly reason: Exclude<PlanInvalidReason, 'empty' | 'stage-id' | 'config'>;
      }
    | { readonly stageId: StageId; readonly reason: 'stage-id'; readonly conflictsWith: StageId }
    | { readonly stageId: StageId; readonly reason: 'config'; readonly field?: string };
  /** A registry lookup that found no strategy with this id. */
  readonly UNKNOWN_STRATEGY: { readonly id: string };
};

export type TournamentErrorCode = keyof TournamentErrorDetails;
export type TournamentError = DomainErrorOf<TournamentErrorDetails>;
/** The errors a format's `initialize` may return. */
export type InitializeError = Extract<
  TournamentError,
  { readonly code: 'CONFIG_INVALID' | 'ENTRIES_INVALID' }
>;

/**
 * Where a slot's entry comes from: the entry at `position` (1 = first) of the source stage —
 * within group `groupId` when that stage has groups (round-robin: always).
 */
export interface SlotSource {
  readonly stageId: StageId;
  readonly groupId?: string;
  readonly position: number;
}

/** Placeholder entry for a stage whose participants are not yet known. */
export interface Slot {
  /** Opaque, unique within the tournament; read `source` instead of parsing it. */
  readonly id: EntryId;
  readonly seed: number;
  readonly separationKey?: string;
  readonly source: SlotSource;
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
  readonly kind: 'separation' | 'firstRound' | 'byes';
  readonly level: number;
  readonly reason: 'impossible' | 'budget';
}

/** How a drawn stage's draw departs from its rules; `relaxed` is empty when every level held. */
export interface DrawNotes {
  readonly relaxed: readonly DrawRelaxation[];
}

export interface TournamentFormat<Config, State> {
  readonly id: string;
  validateConfig(input: unknown): Result<Config, TournamentError>;
  /**
   * The match rules of every match of the stage (TR-8): what a client scores a fixture with and
   * what `applyResult` checks a result against. Lets a caller ask without knowing the config.
   */
  matchRules(config: Config): MatchRules;
  /** Errors: `CONFIG_INVALID` / `ENTRIES_INVALID`; the pipeline adds the stage's `stageId`. */
  initialize(
    stageId: StageId,
    entries: readonly SeededEntry[],
    config: Config,
    random: RandomSource,
  ): Result<State, InitializeError>;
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
