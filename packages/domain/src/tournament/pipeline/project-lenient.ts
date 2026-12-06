/**
 * Lenient mode of the tournament projection, for `simulateCorrection` (TR-11; not exported from the
 * package): the same passes as `projectTournament` (project.ts), but a result the corrected bracket
 * no longer fits is dropped instead of failing the projection.
 */
import { ok, type Result } from '../../shared/result.js';
import type { Fixture, TournamentError } from '../format.js';
import type { FixtureId } from '../ids.js';
import type { StageRun } from './advancement.js';
import { applyToRuns, projectedFixture } from './apply.js';
import { OutOfEvent, untilSettled } from './disqualifications.js';
import {
  passLimit,
  projectRuns,
  settle,
  start,
  type Pass,
  type ProjectionInput,
  type TournamentProjection,
} from './project.js';
import { withdrawalRules, type Withdrawal } from './withdrawals.js';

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
 * and event-disqualified entries are derived as in `projectTournament` (a dropped result never
 * counts as a disqualification); a dropped result's fixture counts as having no result, so a
 * withdrawal may then decide it. Every other error, from the plan, a format's
 * initialize or its applyResult, passes through.
 */
export function projectLeniently(
  input: ProjectionInput,
  reference: TournamentProjection,
): Result<LenientProjection, TournamentError> {
  const init = start(input);
  if (!init.ok) return init;
  const pass = (known: readonly Withdrawal[]) => lenientPass(input, reference, init.value, known);
  const done = untilSettled(pass, passLimit(input));
  if (!done.ok) return done;
  const { runs, derived, found, dropped } = done.value;
  return ok({ projection: projectRuns(runs, derived, found), dropped });
}

/** One pass of `projectLeniently` from the initialized `runs`, with the disqualifications `known`. */
function lenientPass(
  input: ProjectionInput,
  reference: TournamentProjection,
  runs: StageRun[],
  known: readonly Withdrawal[],
): Result<Pass & Pick<LenientProjection, 'dropped'>, TournamentError> {
  const before = fixturesById(reference);
  // `given` shrinks as results are dropped: a dropped result's fixture may then be derived.
  const given = new Set(input.results.map((r) => r.fixtureId));
  const out = new OutOfEvent(input.withdrawn ?? [], known, (withdrawn) => ({
    ...withdrawalRules(withdrawn, input.entries, [], input.occupied ?? []),
    given,
  }));
  let progress = settle({ runs, derived: [] }, out.rules);
  const dropped: FixtureId[] = [];
  for (const result of input.results) {
    if (!progress.ok) return progress;
    const now = projectedFixture(progress.value.runs, result.fixtureId);
    if (now?.status !== 'ready' || !sameSides(now, before.get(result.fixtureId))) {
      dropped.push(result.fixtureId);
      given.delete(result.fixtureId);
      progress = settle(progress.value, out.rules);
      continue;
    }
    const applied = applyToRuns(progress.value.runs, result);
    if (!applied.ok) return applied;
    out.add(applied.value, result);
    progress = settle({ ...progress.value, runs: applied.value }, out.rules);
  }
  return progress.ok ? ok({ ...progress.value, found: out.found, dropped }) : progress;
}
