/**
 * Routing one result to its stage (spec §4.5 "Pipeline"). Shared by the projection (`project.ts`)
 * and the derived walkovers (`withdrawals.ts`).
 */
import { domainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type { Fixture, FixtureResult, TournamentError } from '../format.js';
import type { FixtureId } from '../ids.js';
import { projectFixture, type StageRun } from './advancement.js';

/**
 * Index of the stage whose `<stageId>-` starts the fixture id, or −1. At most one does:
 * `validatePlan` rejects stage ids that could share a fixture id (`reason: 'stage-id'`).
 */
const stageOf = (runs: readonly StageRun[], fixtureId: string): number =>
  runs.findIndex(({ stage }) => fixtureId.startsWith(`${stage.stageId}-`));

/** A fixture as projected now (real entries, projected status), or `undefined` when unknown. */
export function projectedFixture(
  runs: readonly StageRun[],
  fixtureId: FixtureId,
): Fixture | undefined {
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
