/**
 * Correction simulation (TR-11, spec §4.5). Re-projects the tournament with one result replaced
 * and lists the fixtures whose match has to be voided. Fixture ids are positional, so the same
 * id names the same bracket position before and after; the draw is fixed by slots, so only the
 * fixtures whose real participants change (and everything downstream of them) are affected.
 */
import { domainError } from '../shared/domain-error.js';
import { err, ok, type Result } from '../shared/result.js';
import type { Fixture, TournamentError } from './format.js';
import type { FixtureId } from './ids.js';
import { fixturesById, projectLeniently, sameSides } from './pipeline/project-lenient.js';
import {
  projectTournament,
  type ProjectionInput,
  type TournamentProjection,
} from './pipeline/project.js';
import type { GivenResult } from './pipeline/disqualifications.js';

export interface CorrectionInput extends ProjectionInput {
  /**
   * Replaces the result of `correction.fixtureId` in `results`; its `at` is when the correction
   * is made (it orders an event disqualification it creates, TR-12).
   */
  readonly correction: GivenResult;
  /** Fixtures whose match has started (may have no result yet); order and repeats do not matter. */
  readonly started: readonly FixtureId[];
}

export interface CorrectionSimulation {
  /**
   * The tournament after the correction, without the results of `voided` fixtures and with their
   * live matches no longer `occupied` — what the read path shows once the voids are confirmed.
   */
  readonly projection: TournamentProjection;
  /** Sorted by id. */
  readonly voided: readonly FixtureId[];
  /**
   * Ids in `started` that are no fixture of the current tournament (stale or mismatched caller
   * data), sorted by id. They cannot be voided; the caller should log them.
   */
  readonly ignoredStarted: readonly FixtureId[];
}

const live = (f: Fixture | undefined): boolean => f?.status === 'ready' || f?.status === 'done';

/**
 * `correction.fixtureId` must have a result in `results` (else `UNKNOWN_FIXTURE`
 * `{ fixtureId }`); errors of the current projection pass through. The corrected results are
 * re-projected leniently against the current projection (`projectLeniently`): a result whose
 * fixture changed participants or is no longer ready is dropped, which in turn drops what
 * waits on it. `voided` = fixtures with a result or in `started` (never the corrected one) that
 * were dropped, whose real sides changed, or that were `ready`/`done` and are neither now — so
 * never a fixture whose only result is a derived walkover (`withdrawn`): there is no match to
 * void; the derivation follows the corrected projection by itself. A
 * started `bye` or `waiting` fixture with unchanged sides is not voided. Ids in `started` that
 * are no fixture of the current tournament are returned as `ignoredStarted`, not an error.
 */
export function simulateCorrection(
  input: CorrectionInput,
): Result<CorrectionSimulation, TournamentError> {
  const { results, correction, started } = input;
  const current = projectTournament(input);
  if (!current.ok) return current;
  const { fixtureId } = correction;
  if (!results.some((r) => r.fixtureId === fixtureId)) {
    return err(domainError('UNKNOWN_FIXTURE', { fixtureId }));
  }
  const corrected = results.map((r) => (r.fixtureId === fixtureId ? correction : r));
  const next = projectLeniently({ ...input, results: corrected }, current.value);
  if (!next.ok) return next;
  const { projection, dropped } = next.value;
  const before = fixturesById(current.value);
  const after = fixturesById(projection);
  const touched = new Set([...results.map((r) => r.fixtureId), ...started]);
  const voided = [...touched].filter((id) => {
    const was = before.get(id);
    const now = after.get(id);
    if (id === fixtureId || was === undefined) return false;
    return dropped.includes(id) || !sameSides(was, now) || (live(was) && !live(now));
  });
  const shown = readPathAfterVoids({ ...input, results: corrected }, current.value, voided);
  if (!shown.ok) return shown;
  const ignoredStarted = [...new Set(started)].filter((id) => !before.has(id));
  return ok({
    projection: shown.value ?? projection,
    voided: voided.sort(),
    ignoredStarted: ignoredStarted.sort(),
  });
}

/**
 * What the read path shows once the voids are confirmed: a voided live match no longer occupies
 * its fixture, so a withdrawal may now decide it (spec §5.4) — the corrected input re-projected
 * with `occupied` minus `voided`. `undefined` when no voided fixture is occupied (the projection
 * already is that). Freeing a fixture only fills fixtures that were waiting, which had no result
 * to keep, so `voided` stays as computed.
 */
function readPathAfterVoids(
  corrected: ProjectionInput,
  reference: TournamentProjection,
  voided: readonly FixtureId[],
): Result<TournamentProjection | undefined, TournamentError> {
  const occupied = corrected.occupied ?? [];
  if (!occupied.some((id) => voided.includes(id))) return ok(undefined);
  const freed = occupied.filter((id) => !voided.includes(id));
  const next = projectLeniently({ ...corrected, occupied: freed }, reference);
  return next.ok ? ok(next.value.projection) : next;
}
