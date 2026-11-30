/**
 * Correction simulation (TR-11, spec §4.5). Re-projects the tournament with one result replaced
 * and lists the fixtures whose match has to be voided. Fixture ids are positional, so the same
 * id names the same bracket position before and after; the draw is fixed by slots, so only the
 * fixtures whose real participants change (and everything downstream of them) are affected.
 */
import { domainError } from '../shared/domain-error.js';
import { err, ok, type Result } from '../shared/result.js';
import type { Fixture, FixtureResult, SeededEntry, TournamentError } from './format.js';
import type { FixtureId } from './ids.js';
import type { TournamentPlan } from './pipeline/plan.js';
import {
  projectLeniently,
  projectTournament,
  type TournamentProjection,
} from './pipeline/project.js';

export interface CorrectionSimulation {
  /** The tournament after the correction, without the results of `voided` fixtures. */
  projection: TournamentProjection;
  /** Sorted by id. */
  voided: readonly FixtureId[];
}

const byId = (p: TournamentProjection): ReadonlyMap<FixtureId, Fixture> =>
  new Map(p.stages.flatMap((s) => s.fixtures).map((f) => [f.id, f]));

/** Same real sides (a, b in order) and still `ready` or `done`. */
const holds = (was: Fixture, now: Fixture | undefined): boolean =>
  now !== undefined &&
  now.a === was.a &&
  now.b === was.b &&
  (now.status === 'ready' || now.status === 'done');

/**
 * `correction.fixtureId` must have a result in `results` (else `UNKNOWN_FIXTURE`
 * `{ fixtureId }`); errors of the current projection pass through. The corrected results are
 * re-projected leniently against the current projection (`projectLeniently`): a result whose
 * fixture changed participants or is no longer ready is dropped, which in turn drops what
 * waits on it. `voided` = fixtures with a result or in `started` that were dropped, changed
 * participants or are no longer ready or done — never the corrected fixture itself. Ids in
 * `started` that are no fixture of the tournament are ignored.
 */
export function simulateCorrection(
  plan: TournamentPlan,
  entries: readonly SeededEntry[],
  seed: string,
  results: readonly FixtureResult[],
  correction: FixtureResult,
  started: ReadonlySet<FixtureId>,
): Result<CorrectionSimulation, TournamentError> {
  const current = projectTournament(plan, entries, seed, results);
  if (!current.ok) return current;
  const { fixtureId } = correction;
  if (!results.some((r) => r.fixtureId === fixtureId)) {
    return err(domainError('UNKNOWN_FIXTURE', { fixtureId }));
  }
  const corrected = results.map((r) => (r.fixtureId === fixtureId ? correction : r));
  const next = projectLeniently({ plan, entries, seed, results: corrected }, current.value);
  if (!next.ok) return next;
  const { projection, dropped } = next.value;
  const before = byId(current.value);
  const after = byId(projection);
  const touched = new Set([...results.map((r) => r.fixtureId), ...started]);
  const voided = [...touched].filter((id) => {
    const was = before.get(id);
    if (id === fixtureId || was === undefined) return false;
    return dropped.includes(id) || !holds(was, after.get(id));
  });
  return ok({ projection, voided: voided.sort() });
}
