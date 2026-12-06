/**
 * Multi-stage tournament projection (spec §4.5 "Pipeline"). Pure: the same plan, entries, seed and
 * results always give the same projection. Its lenient mode for `simulateCorrection` (TR-11) is
 * `projectLeniently` (project-lenient.ts); both share `start`, `applyToRuns` (apply.ts), `settle`
 * — the derived walkovers of withdrawn entries (withdrawals.ts), event-disqualified ones included
 * (disqualifications.ts, TR-12) — the passes (`untilSettled`, `passLimit`) and `projectRuns`.
 */
import { domainError } from '../../shared/domain-error.js';
import { deriveRandom } from '../../shared/random.js';
import { err, ok, type Result } from '../../shared/result.js';
import type {
  DrawNotes,
  Fixture,
  InitializeError,
  SeededEntry,
  Slot,
  TournamentError,
} from '../format.js';
import type { EntryId, FixtureId, StageId } from '../ids.js';
import {
  finalStandings,
  projectFixture,
  realEntry,
  realStandings,
  type StageRun,
  type TournamentStanding,
} from './advancement.js';
import { applyToRuns } from './apply.js';
import { OutOfEvent, untilSettled, type GivenResult } from './disqualifications.js';
import { validatePlan, type TournamentPlan, type ValidStage } from './plan.js';
import {
  deriveWithdrawals,
  withdrawalRules,
  type Derivation,
  type Withdrawal,
  type WithdrawalRules,
} from './withdrawals.js';

export interface StageProjection {
  readonly stageId: StageId;
  readonly formatId: string;
  /** Real entries; a side whose slot is not filled yet is `null`. */
  readonly fixtures: readonly Fixture[];
  /** Fixtures that accept a result now: format-ready with both sides filled. */
  readonly pending: readonly Fixture[];
  /** Rows of entries already known (real ids); `disqualified` per TR-12. */
  readonly standings: readonly TournamentStanding[];
  readonly complete: boolean;
  /** Formats with a draw (knockout): which draw levels were relaxed and why; absent otherwise. */
  readonly drawNotes?: DrawNotes;
}

export interface TournamentProjection {
  readonly stages: readonly StageProjection[];
  readonly complete: boolean;
  /** See `finalStandings` (advancement.ts). */
  readonly finalStandings: readonly TournamentStanding[];
}

const asEntry = (slot: Slot): SeededEntry => ({
  entryId: slot.id,
  seed: slot.seed,
  ...(slot.separationKey === undefined ? {} : { separationKey: slot.separationKey }),
});

/**
 * A format's initialize error with the stage that raised it added to its details. One branch per
 * code: a spread over the union would lose which details belong to which code.
 */
const inStage = (error: InitializeError, stageId: StageId): InitializeError =>
  error.code === 'CONFIG_INVALID'
    ? domainError(error.code, { ...error.details, stageId })
    : domainError(error.code, { ...error.details, stageId });

/**
 * Every stage up front: stage 1 from `entries`, stage k + 1 from stage k's slots; each stage
 * draws from `deriveRandom(seed, '<stageId>/draw')`. The format's initialize errors pass through
 * with the stage's `stageId` added to their details (round-robin: `qualifiersPerGroup`, and so
 * `advance.count`, must be below the smallest group).
 */
export function initializeRuns(
  stages: readonly ValidStage[],
  entries: readonly SeededEntry[],
  seed: string,
): Result<StageRun[], TournamentError> {
  const runs: StageRun[] = [];
  let current = entries;
  let slots: ReadonlyMap<EntryId, Slot> = new Map();
  for (const stage of stages) {
    const random = deriveRandom(seed, `${stage.stageId}/draw`);
    const init = stage.format.initialize(stage.stageId, current, stage.config, random);
    if (!init.ok) return err(inStage(init.error, stage.stageId));
    runs.push({ stage, state: init.value, slots });
    const next =
      stage.advance === undefined
        ? []
        : (stage.format.advancement?.slots(init.value, stage.advance.count) ?? []);
    current = next.map(asEntry);
    slots = new Map(next.map((s) => [s.id, s]));
  }
  return ok(runs);
}

/** What a projection marks: the derived walkovers' fixtures and the event-disqualified entries (TR-12). */
interface Marks {
  readonly derived: ReadonlySet<FixtureId>;
  readonly disqualified: ReadonlySet<EntryId>;
}

function stageProjection(
  runs: readonly StageRun[],
  k: number,
  run: StageRun,
  { derived, disqualified }: Marks,
): StageProjection {
  const { stage, state } = run;
  const fixtures = stage.format.fixtures(state).map((f) => {
    const projected = projectFixture(runs, k, f);
    return derived.has(f.id) ? { ...projected, derived: true as const } : projected;
  });
  return {
    stageId: stage.stageId,
    formatId: stage.format.id,
    fixtures,
    pending: fixtures.filter((f) => f.status === 'ready'),
    standings: realStandings(
      stage.format.standings(state),
      (id) => realEntry(runs, k, id),
      disqualified,
    ),
    complete: stage.format.isComplete(state),
    ...(stage.format.drawNotes === undefined ? {} : { drawNotes: stage.format.drawNotes(state) }),
  };
}

/**
 * The projection of `runs`; the fixtures in `derived` are marked `derived: true`, the standing rows
 * of the entries in `disqualified` are flagged (TR-12).
 */
export function projectRuns(
  runs: readonly StageRun[],
  derived: readonly FixtureId[] = [],
  disqualified: readonly Withdrawal[] = [],
): TournamentProjection {
  const marks: Marks = {
    derived: new Set(derived),
    disqualified: new Set(disqualified.map((d) => d.entryId)),
  };
  const stages = runs.map((run, k) => stageProjection(runs, k, run, marks));
  return {
    stages,
    complete: stages.every((s) => s.complete),
    finalStandings: finalStandings(runs, marks.disqualified),
  };
}

export interface ProjectionInput {
  readonly plan: TournamentPlan;
  readonly entries: readonly SeededEntry[];
  readonly seed: string;
  /**
   * Given results in play order. Two `disqualified` losses of one entry put it out of the event
   * from the later `at` (TR-12, disqualifications.ts): it is then treated as withdrawn, and its
   * standing rows are flagged `disqualified`.
   */
  readonly results: readonly GivenResult[];
  /**
   * Withdrawn entries (TR-10, spec 2026-12-05 §5.4): each pending fixture of theirs without a
   * result in `results` gets a derived walkover for the other side (withdrawals.ts), marked
   * `derived: true`. An entry also event-disqualified is out from the earlier of the two times.
   * Absent or empty: nothing is derived for a withdrawal.
   */
  readonly withdrawn?: readonly Withdrawal[];
  /**
   * Fixtures that have a live match and no result yet (spec §5.4: a live match of a withdrawing
   * player is not touched). Never derived: such a fixture stays pending until a result is given
   * for it (e.g. a retirement) or it is no longer listed (its match was voided), and then the
   * derivation applies. Order and repeats do not matter.
   */
  readonly occupied?: readonly FixtureId[];
}

/** Plan validation (`PLAN_INVALID`) and every stage initialized, no result applied yet. */
export function start(
  input: Pick<ProjectionInput, 'plan' | 'entries' | 'seed'>,
): Result<StageRun[], TournamentError> {
  const stages = validatePlan(input.plan);
  return stages.ok ? initializeRuns(stages.value, input.entries, input.seed) : stages;
}

/** The walkovers now due, added to those derived before. */
export function settle(
  progress: Derivation,
  rules: WithdrawalRules,
): Result<Derivation, TournamentError> {
  const next = deriveWithdrawals(progress.runs, rules);
  if (!next.ok) return next;
  return ok({ runs: next.value.runs, derived: [...progress.derived, ...next.value.derived] });
}

/** The runs and derived walkovers at the end of a pass, with the event disqualifications it found. */
export interface Pass extends Derivation {
  readonly found: readonly Withdrawal[];
}

/** The `untilSettled` bound of its grow phase (E · R + 1, see there). */
export const passLimit = (input: ProjectionInput): number =>
  input.entries.length * input.results.length + 1;

/**
 * Validates the plan (`PLAN_INVALID`), initializes every stage and applies `results` in order;
 * the first rejected result is the error (spec §4.5). With `withdrawn`, the walkovers due are
 * derived before the first result and after each one, so a given result may follow a derived
 * walkover (a knockout match after a group finished by walkovers); a fixture with a result in
 * `results` is never derived. The outcome is the same as deriving after all results whenever
 * that order succeeds. Event-disqualified entries (TR-12) are out like withdrawn ones, settled
 * over passes (`untilSettled`); their standing rows are flagged.
 */
export function projectTournament(
  input: ProjectionInput,
): Result<TournamentProjection, TournamentError> {
  const init = start(input);
  if (!init.ok) return init;
  const given = input.results.map((r) => r.fixtureId);
  const rulesOf = (withdrawn: readonly Withdrawal[]): WithdrawalRules =>
    withdrawalRules(withdrawn, input.entries, given, input.occupied ?? []);
  const pass = (known: readonly Withdrawal[]): Result<Pass, TournamentError> => {
    const out = new OutOfEvent(input.withdrawn ?? [], known, rulesOf);
    let progress = settle({ runs: init.value, derived: [] }, out.rules);
    for (const result of input.results) {
      if (!progress.ok) return progress;
      const applied = applyToRuns(progress.value.runs, result);
      if (!applied.ok) return applied;
      out.add(applied.value, result);
      progress = settle({ ...progress.value, runs: applied.value }, out.rules);
    }
    return progress.ok ? ok({ ...progress.value, found: out.found }) : progress;
  };
  const done = untilSettled(pass, passLimit(input));
  if (!done.ok) return done;
  return ok(projectRuns(done.value.runs, done.value.derived, done.value.found));
}
