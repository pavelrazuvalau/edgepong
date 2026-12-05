/**
 * Multi-stage tournament projection (spec §4.5 "Pipeline"). Pure: the same plan, entries, seed and
 * results always give the same projection. `projectLeniently` is the lenient mode that
 * `simulateCorrection` (TR-11) uses; both share `initializeRuns`, `applyToRuns`, `projectRuns`.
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
import { validatePlan, type TournamentPlan, type ValidStage } from './plan.js';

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

/**
 * Index of the stage whose `<stageId>-` starts the fixture id, or −1. At most one does:
 * `validatePlan` rejects stage ids that could share a fixture id (`reason: 'stage-id'`).
 */
const stageOf = (runs: readonly StageRun[], fixtureId: string): number =>
  runs.findIndex(({ stage }) => fixtureId.startsWith(`${stage.stageId}-`));

/** A fixture as projected now (real entries, projected status), or `undefined` when unknown. */
function projectedFixture(runs: readonly StageRun[], fixtureId: FixtureId): Fixture | undefined {
  const k = stageOf(runs, fixtureId);
  const run = runs[k];
  const fixture = run?.stage.format.fixtures(run.state).find((f) => f.id === fixtureId);
  return fixture === undefined ? undefined : projectFixture(runs, k, fixture);
}

/**
 * One result, routed by fixture id. `UNKNOWN_FIXTURE` when no stage matches; `FIXTURE_NOT_READY`
 * (`{ fixtureId, status: 'waiting' }`) when a side's slot is not filled yet; otherwise the
 * format decides (its errors pass through).
 */
export function applyToRuns(
  runs: readonly StageRun[],
  result: FixtureResult,
): Result<StageRun[], TournamentError> {
  const { fixtureId } = result;
  const k = stageOf(runs, fixtureId);
  const run = runs[k];
  if (run === undefined) return err(domainError('UNKNOWN_FIXTURE', { fixtureId }));
  if (projectedFixture(runs, fixtureId)?.status === 'waiting') {
    return err(domainError('FIXTURE_NOT_READY', { fixtureId, status: 'waiting' } as const));
  }
  const next = run.stage.format.applyResult(run.state, result);
  if (!next.ok) return next;
  return ok(runs.map((r, i) => (i === k ? { ...r, state: next.value } : r)));
}

function stageProjection(runs: readonly StageRun[], k: number, run: StageRun): StageProjection {
  const { stage, state } = run;
  const fixtures = stage.format.fixtures(state).map((f) => projectFixture(runs, k, f));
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

export function projectRuns(runs: readonly StageRun[]): TournamentProjection {
  const stages = runs.map((run, k) => stageProjection(runs, k, run));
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
}

/** Plan validation (`PLAN_INVALID`) and every stage initialized, no result applied yet. */
function start(
  input: Pick<ProjectionInput, 'plan' | 'entries' | 'seed'>,
): Result<StageRun[], TournamentError> {
  const stages = validatePlan(input.plan);
  return stages.ok ? initializeRuns(stages.value, input.entries, input.seed) : stages;
}

/**
 * Validates the plan (`PLAN_INVALID`), initializes every stage and applies `results` in order;
 * the first rejected result is the error (spec §4.5).
 */
export function projectTournament(
  plan: TournamentPlan,
  entries: readonly SeededEntry[],
  seed: string,
  results: readonly FixtureResult[],
): Result<TournamentProjection, TournamentError> {
  let runs = start({ plan, entries, seed });
  for (const result of results) {
    if (!runs.ok) break;
    runs = applyToRuns(runs.value, result);
  }
  return runs.ok ? ok(projectRuns(runs.value)) : runs;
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
 * same fixture in `reference` (the projection before the correction). Every other error, from
 * the plan, a format's initialize or its applyResult, passes through.
 */
export function projectLeniently(
  input: ProjectionInput,
  reference: TournamentProjection,
): Result<LenientProjection, TournamentError> {
  const before = fixturesById(reference);
  const init = start(input);
  if (!init.ok) return init;
  let runs = init.value;
  const dropped: FixtureId[] = [];
  for (const result of input.results) {
    const now = projectedFixture(runs, result.fixtureId);
    if (now?.status !== 'ready' || !sameSides(now, before.get(result.fixtureId))) {
      dropped.push(result.fixtureId);
      continue;
    }
    const next = applyToRuns(runs, result);
    if (!next.ok) return next;
    runs = next.value;
  }
  return ok({ projection: projectRuns(runs), dropped });
}
