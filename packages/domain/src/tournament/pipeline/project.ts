/**
 * Multi-stage tournament projection (spec §4.5 "Pipeline"). Pure: the same plan, entries, seed and
 * results always give the same projection. Built from three steps that `simulateCorrection`
 * (TR-11) reuses with its own error handling: `initializeRuns`, `applyToRuns`, `projectRuns`.
 */
import { domainError } from '../../shared/domain-error.js';
import { deriveRandom } from '../../shared/random.js';
import { err, ok, type Result } from '../../shared/result.js';
import type {
  Fixture,
  FixtureResult,
  SeededEntry,
  Slot,
  Standing,
  TournamentError,
} from '../format.js';
import type { EntryId, StageId } from '../ids.js';
import {
  finalStandings,
  projectFixture,
  realEntry,
  realStandings,
  type StageRun,
} from './advancement.js';
import { validatePlan, type TournamentPlan, type ValidStage } from './plan.js';

export interface StageProjection {
  stageId: StageId;
  formatId: string;
  /** Real entries; a side whose slot is not filled yet is `null`. */
  fixtures: readonly Fixture[];
  /** Fixtures that accept a result now: format-ready with both sides filled. */
  pending: readonly Fixture[];
  /** Rows of entries already known (real ids). */
  standings: readonly Standing[];
  complete: boolean;
}

export interface TournamentProjection {
  stages: readonly StageProjection[];
  complete: boolean;
  /** See `finalStandings` (advancement.ts). */
  finalStandings: readonly Standing[];
}

const asEntry = (slot: Slot): SeededEntry => ({
  entryId: slot.id,
  seed: slot.seed,
  ...(slot.separationKey === undefined ? {} : { separationKey: slot.separationKey }),
});

/**
 * True when some group of the initialized stage has fewer entries than `advance.count`: the
 * group sizes are known only once the entries are, so this part of the plan check runs here.
 * Groups are counted from the stage's standings, which list every entry before any result.
 */
function shortGroup(stage: ValidStage, state: unknown): boolean {
  const count = stage.advance?.count ?? 0;
  const sizes = new Map<string, number>();
  for (const s of stage.format.standings(state)) {
    sizes.set(s.groupId ?? '', (sizes.get(s.groupId ?? '') ?? 0) + 1);
  }
  return [...sizes.values()].some((size) => size < count);
}

/**
 * Every stage up front: stage 1 from `entries`, stage k + 1 from stage k's slots; each stage
 * draws from `deriveRandom(seed, '<stageId>/draw')`. The format's initialize errors pass through;
 * `advance.count` above a group's size is `PLAN_INVALID { stageId, reason: 'advance-count' }`.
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
    if (!init.ok) return init;
    runs.push({ stage, state: init.value, slots });
    const next =
      stage.advance === undefined
        ? []
        : (stage.format.advancement?.slots(init.value, stage.advance.count) ?? []);
    if (stage.advance !== undefined && shortGroup(stage, init.value)) {
      return err(domainError('PLAN_INVALID', { stageId: stage.stageId, reason: 'advance-count' }));
    }
    current = next.map(asEntry);
    slots = new Map(next.map((s) => [s.id, s]));
  }
  return ok(runs);
}

/** Index of the stage whose `<stageId>-` is the longest prefix of the fixture id, or −1. */
function stageOf(runs: readonly StageRun[], fixtureId: string): number {
  let best = -1;
  let length = -1;
  runs.forEach(({ stage }, k) => {
    if (fixtureId.startsWith(`${stage.stageId}-`) && stage.stageId.length > length) {
      best = k;
      length = stage.stageId.length;
    }
  });
  return best;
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
  const { format } = run.stage;
  const fixture = format.fixtures(run.state).find((f) => f.id === fixtureId);
  if (fixture !== undefined && projectFixture(runs, k, fixture).status === 'waiting') {
    return err(domainError('FIXTURE_NOT_READY', { fixtureId, status: 'waiting' }));
  }
  const next = format.applyResult(run.state, result);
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
  const stages = validatePlan(plan);
  if (!stages.ok) return stages;
  let runs = initializeRuns(stages.value, entries, seed);
  for (const result of results) {
    if (!runs.ok) break;
    runs = applyToRuns(runs.value, result);
  }
  return runs.ok ? ok(projectRuns(runs.value)) : runs;
}
