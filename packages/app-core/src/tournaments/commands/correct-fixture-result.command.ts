import { CorrectFixtureInput, type MatchView } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import {
  checkOutcome,
  correctLinkedMatch,
  fixtureResult,
  matchPlayers,
  requireConfirmation,
  toMatchView,
  voidMatch,
  type MatchRecord,
} from '../../matches/index.js';
import { appError, type AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { Ctx } from '../../shared/ctx.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { BusinessLog } from '../../shared/logger.js';
import type { ReadTx } from '../../shared/store.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import { correctionVoids, requireConfirmedVoids } from '../correction-voids.js';
import { fixtureNotReady } from '../fixture-not-ready.js';
import { projectFor } from '../project.js';
import { requireDrawn } from '../require-drawn.js';
import { touchTournament } from '../touch-tournament.js';
import type { TournamentRead } from '../tournament-reader.js';

/**
 * `tournaments.correctResult` (TR-11, MT-7, spec 4b §5.3): corrects the result of a fixture of a drawn tournament,
 * judged by the match's rules (`RESULT_INVALID`) and confirmed per MT-7. The domain's `simulateCorrection` says
 * which later fixtures' matches the correction voids (`correctionVoids`); they must be confirmed exactly
 * (`requireConfirmedVoids`, `CORRECTION_AFFECTS_BRACKET` with the current list otherwise). One commit puts the
 * tournament record (`touchTournament`), voids every listed match — a live one too, its scorer then gets
 * `MATCH_NOT_LIVE` — and corrects the match (`correctLinkedMatch`: after the fact the outcome is replaced, a
 * live-mode match appends `result.corrected` with the reason); the history watermarks move once. Its
 * `MatchCorrected` event refreshes the league's rating, which also drops the voided matches (same league).
 */
export const correctFixtureResult = defineCommand<CorrectFixtureInput, MatchView>(
  'tournaments.correctResult',
  CorrectFixtureInput,
  (deps, ctx, input) => deps.store.read((tx) => decide(tx, deps, ctx, input)),
);

async function decide(
  tx: ReadTx,
  deps: CoreDeps,
  ctx: Ctx,
  input: CorrectFixtureInput,
): Promise<Result<Decision<MatchView>, AppCoreError>> {
  const found = await requireDrawn(tx, input.tournamentId);
  if (!found.ok) return found;
  const read = found.value;
  const target = resultMatchOf(read, input.fixtureId);
  if (!target.ok) return target;
  const match = target.value;
  const outcome = checkOutcome(match.rules, input.outcome);
  if (!outcome.ok) return outcome;
  const now = deps.clock.now();
  const stamp = { by: ctx.actor, at: now };
  const players = await matchPlayers(tx, match);
  const confirmation = requireConfirmation({ outcome: outcome.value }, players, input, stamp);
  if (!confirmation.ok) return confirmation;
  const { voided, ignoredStarted } = correctionVoids(read, input.fixtureId, outcome.value, match);
  const confirmed = requireConfirmedVoids(voided, input.confirmVoided);
  if (!confirmed.ok) return confirmed;

  let changes = touchTournament(ChangeSet.empty, read, now).changes;
  for (const v of voided) changes = await voidMatch(tx, changes, v.match, now);
  const corrected = await correctLinkedMatch(tx, deps, changes, {
    match,
    outcome: outcome.value,
    reason: input.reason,
    confirmation: confirmation.value,
    now,
  });
  if (!corrected.ok) return corrected;

  const tournamentId = read.tournament.id;
  const log: BusinessLog[] = voided.map((v) => ({
    event: 'match.voided',
    fields: { matchId: v.match.id, tournamentId },
  }));
  log.push({
    event: 'tournament.corrected',
    fields: {
      tournamentId,
      fixtureId: input.fixtureId,
      matchId: match.id,
      voidedCount: voided.length,
    },
  });
  if (ignoredStarted > 0) {
    log.push({
      event: 'tournament.correction.ignored_started',
      fields: { tournamentId, count: ignoredStarted },
      level: 'warn',
    });
  }
  return ok({
    changes: corrected.value.changes,
    value: toMatchView(corrected.value.match),
    events: [{ type: 'MatchCorrected', leagueId: match.leagueId, matchId: match.id }],
    log,
  });
}

/**
 * The match that gives the fixture its result (`fixtureResult`). A fixture whose latest kept match has none (live,
 * voided, abandoned without an outcome) is `MATCH_NOT_FINISHED` with that match; one without any kept match is
 * `FIXTURE_NOT_READY` with its projected status (`unknown` when the draw has no such fixture, `done` for a derived
 * walkover) — there is no match to name.
 */
function resultMatchOf(read: TournamentRead, fixtureId: string): Result<MatchRecord, AppCoreError> {
  // Kept linked matches come by fixture id, then match id (UUIDv7: creation order): the last is the latest.
  const ofFixture = read.matches.filter((m) => m.tournament?.fixtureId === fixtureId);
  const withResult = ofFixture.find((m) => fixtureResult(m) !== null);
  if (withResult !== undefined) return ok(withResult);
  const latest = ofFixture.at(-1);
  if (latest !== undefined) {
    return err(appError('MATCH_NOT_FINISHED', { matchId: latest.id, status: latest.status }));
  }
  const fixture = projectFor(read)
    ?.stages.flatMap((s) => s.fixtures)
    .find((f) => f.id === fixtureId);
  return err(fixtureNotReady(fixtureId, fixture?.status, 'no-match'));
}
