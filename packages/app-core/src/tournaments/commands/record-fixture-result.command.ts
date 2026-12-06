import { FixtureResultInput, type MatchView } from '@edgepong/contracts';
import { ok, type Result } from '@edgepong/domain';
import {
  bumpMatchHistories,
  checkOutcome,
  linkedMatchDraft,
  matchPlayers,
  requireConfirmation,
  toMatchView,
} from '../../matches/index.js';
import type { AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { Ctx } from '../../shared/ctx.js';
import type { ReadTx } from '../../shared/store.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import { fixtureToPlay } from '../fixture-to-play.js';
import { touchTournament } from '../touch-tournament.js';

/**
 * `tournaments.recordResult` (TR-8, TR-10, MT-7, spec 4b §5.2): a result entered after the fact for a pending
 * fixture (`fixtureToPlay`) — any outcome kind, a walkover, retirement or disqualification too — judged by the
 * domain's `validateOutcome` against the stage rules (`RESULT_INVALID`) and confirmed per MT-7. Stored as a
 * finished linked match, rated as the tournament is (a walkover never counts for the rating, ADR-0008). The commit
 * puts the tournament record at the version read and bumps `tournamentHistory` (and `leagueHistory` when the
 * match counts for the rating): two results decided from one snapshot conflict.
 */
export const recordFixtureResult = defineCommand<FixtureResultInput, MatchView>(
  'tournaments.recordResult',
  FixtureResultInput,
  (deps, ctx, input) => deps.store.read((tx) => decide(tx, deps, ctx, input)),
);

async function decide(
  tx: ReadTx,
  deps: CoreDeps,
  ctx: Ctx,
  input: FixtureResultInput,
): Promise<Result<Decision<MatchView>, AppCoreError>> {
  const found = await fixtureToPlay(tx, input.tournamentId, input.fixtureId);
  if (!found.ok) return found;
  const { read, a, b, rules, link } = found.value;
  const { tournament } = read;
  const outcome = checkOutcome(rules, input.outcome);
  if (!outcome.ok) return outcome;
  const now = deps.clock.now();
  const confirmation = requireConfirmation(
    { outcome: outcome.value },
    await matchPlayers(tx, { a, b }),
    input,
    { by: ctx.actor, at: now },
  );
  if (!confirmation.ok) return confirmation;

  const match = linkedMatchDraft(deps, {
    leagueId: tournament.leagueId,
    a,
    b,
    rules,
    rated: tournament.rated,
    link,
    playedAt: input.playedAt ?? now,
    now,
    mode: 'after-the-fact',
    outcome: outcome.value,
    confirmation: confirmation.value,
  });
  const touched = touchTournament(ChangeSet.empty, read, now).changes.put('match', match, null);
  const changes = await bumpMatchHistories(tx, touched, { before: null, after: match, now });
  const fields = {
    matchId: match.id,
    leagueId: tournament.leagueId,
    tournamentId: tournament.id,
    fixtureId: link.fixtureId,
    status: match.status,
    rated: match.rated,
  };
  return ok({
    changes,
    value: toMatchView(match),
    events: [{ type: 'MatchFinished', leagueId: tournament.leagueId, matchId: match.id }],
    log: [{ event: 'match.finished', fields }],
  });
}
