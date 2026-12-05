/**
 * Multi-stage tournament projection (spec §4.5 "Pipeline"). Pure: the same plan, entries, seed and
 * results always give the same projection. `projectLeniently` is the lenient mode that
 * `simulateCorrection` (TR-11) uses; both share `initializeRuns`, `applyToRuns` (apply.ts), the
 * derived walkovers of withdrawn entries (withdrawals.ts) and `projectRuns`.
 */
import { domainError } from '../../shared/domain-error.js';
import { deriveRandom } from '../../shared/random.js';
import { err, ok, type Result } from '../../shared/result.js';
import type {
  DrawNotes,
  Fixture,
  FixtureResult,
  InitializeError,
  SeededEntry,
  Slot,
  Standing,
  TournamentError,
} from '../format.js';
import type { EntryId, FixtureId, StageId } from '../ids.js';
import {
  finalStandings,
  projectFixture,
  realEntry,
  realStandings,
  type StageRun,
} from './advancement.js';
import { applyToRuns, projectedFixture } from './apply.js';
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
  /** Rows of entries already known (real ids). */
  readonly standings: readonly Standing[];
  readonly complete: boolean;
  /** Formats with a draw (knockout): which draw levels were relaxed and why; absent otherwise. */
  readonly drawNotes?: DrawNotes;
}

export interface TournamentProjection {
  readonly stages: readonly StageProjection[];
  readonly complete: boolean;
  /** See `finalStandings` (advancement.ts). */
  readonly finalStandings: readonly Standing[];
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

function stageProjection(
  runs: readonly StageRun[],
  k: number,
  run: StageRun,
  derived: ReadonlySet<FixtureId>,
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
    standings: realStandings(stage.format.standings(state), (id) => realEntry(runs, k, id)),
    complete: stage.format.isComplete(state),
    ...(stage.format.drawNotes === undefined ? {} : { drawNotes: stage.format.drawNotes(state) }),
  };
}

/** The projection of `runs`; the fixtures in `derived` are marked `derived: true`. */
export function projectRuns(
  runs: readonly StageRun[],
  derived: readonly FixtureId[] = [],
): TournamentProjection {
  const marked = new Set(derived);
  const stages = runs.map((run, k) => stageProjection(runs, k, run, marked));
  return {
    stages,
    complete: stages.every((s) => s.complete),
    finalStandings: finalStandings(runs),
  };
}

export interface ProjectionInput {
  readonly plan: TournamentPlan;
  readonly entries: readonly SeededEntry[];
  readonly seed: string;
  readonly results: readonly FixtureResult[];
  /**
   * Withdrawn entries (TR-10, spec 2026-12-05 §5.4): each pending fixture of theirs without a
   * result in `results` gets a derived walkover for the other side (withdrawals.ts), marked
   * `derived: true`. Absent or empty: nothing is derived.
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
function start(
  input: Pick<ProjectionInput, 'plan' | 'entries' | 'seed'>,
): Result<StageRun[], TournamentError> {
  const stages = validatePlan(input.plan);
  return stages.ok ? initializeRuns(stages.value, input.entries, input.seed) : stages;
}

/** The walkovers now due, added to those derived before. */
function settle(progress: Derivation, rules: WithdrawalRules): Result<Derivation, TournamentError> {
  const next = deriveWithdrawals(progress.runs, rules);
  if (!next.ok) return next;
  return ok({ runs: next.value.runs, derived: [...progress.derived, ...next.value.derived] });
}

/**
 * Validates the plan (`PLAN_INVALID`), initializes every stage and applies `results` in order;
 * the first rejected result is the error (spec §4.5). With `withdrawn`, the walkovers due are
 * derived before the first result and after each one, so a given result may follow a derived
 * walkover (a knockout match after a group finished by walkovers); a fixture with a result in
 * `results` is never derived. The outcome is the same as deriving after all results whenever
 * that order succeeds.
 */
export function projectTournament(
  input: ProjectionInput,
): Result<TournamentProjection, TournamentError> {
  const init = start(input);
  if (!init.ok) return init;
  const given = input.results.map((r) => r.fixtureId);
  const rules = withdrawalRules(input.withdrawn ?? [], input.entries, given, input.occupied ?? []);
  let progress = settle({ runs: init.value, derived: [] }, rules);
  for (const result of input.results) {
    if (!progress.ok) return progress;
    const applied = applyToRuns(progress.value.runs, result);
    progress = applied.ok ? settle({ ...progress.value, runs: applied.value }, rules) : applied;
  }
  return progress.ok ? ok(projectRuns(progress.value.runs, progress.value.derived)) : progress;
}

/** Every fixture of the projection by id. */
export const fixturesById = (p: TournamentProjection): ReadonlyMap<FixtureId, Fixture> =>
  new Map(p.stages.flatMap((s) => s.fixtures).map((f) => [f.id, f]));

/** Both fixtures known and with the same real sides, in order (side A/B decides the outcome). */
export const sameSides = (x: Fixture | undefined, y: Fixture | undefined): boolean =>
  x !== undefined && y !== undefined && x.a === y.a && x.b === y.b;

export interface LenientProjection {
  readonly projection: TournamentProjection;
  /** Fixture ids of the results left out, in the order of `results`. */
  readonly dropped: readonly FixtureId[];
}

/**
 * Lenient mode for `simulateCorrection` (TR-11; not exported from the package). Like
 * `projectTournament`, but a result is dropped instead of failing when its fixture is unknown,
 * not `ready` (incl. already done), or its real sides (a, b — order matters) differ from the
 * same fixture in `reference` (the projection before the correction). Walkovers of `withdrawn`
 * entries are derived as in `projectTournament`; a dropped result's fixture counts as having no
 * result, so a withdrawal may then decide it. Every other error, from the plan, a format's
 * initialize or its applyResult, passes through.
 */
export function projectLeniently(
  input: ProjectionInput,
  reference: TournamentProjection,
): Result<LenientProjection, TournamentError> {
  const before = fixturesById(reference);
  const init = start(input);
  if (!init.ok) return init;
  // `given` shrinks as results are dropped: a dropped result's fixture may then be derived.
  const given = new Set(input.results.map((r) => r.fixtureId));
  const rules: WithdrawalRules = {
    ...withdrawalRules(input.withdrawn ?? [], input.entries, [], input.occupied ?? []),
    given,
  };
  let progress = settle({ runs: init.value, derived: [] }, rules);
  const dropped: FixtureId[] = [];
  for (const result of input.results) {
    if (!progress.ok) return progress;
    const { runs } = progress.value;
    const now = projectedFixture(runs, result.fixtureId);
    if (now?.status !== 'ready' || !sameSides(now, before.get(result.fixtureId))) {
      dropped.push(result.fixtureId);
      given.delete(result.fixtureId);
      progress = settle(progress.value, rules);
      continue;
    }
    const applied = applyToRuns(runs, result);
    progress = applied.ok ? settle({ ...progress.value, runs: applied.value }, rules) : applied;
  }
  if (!progress.ok) return progress;
  const { runs, derived } = progress.value;
  return ok({ projection: projectRuns(runs, derived), dropped });
}
