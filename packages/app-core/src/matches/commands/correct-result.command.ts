import { CorrectResultInput, type MatchView } from '@edgepong/contracts';
import { ok, type Result } from '@edgepong/domain';
import type { AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { Ctx } from '../../shared/ctx.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { ReadTx } from '../../shared/store.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import { checkOutcome } from '../check-outcome.js';
import { requireConfirmation } from '../confirmation.js';
import { applyCorrection, checkCorrectable } from '../correction.js';
import { matchPlayers } from '../match-players.js';
import { toMatchView } from '../match-reader.js';
import { requireLeagueMatch } from '../require-match.js';

/**
 * `matches.correctResult` (MT-4): corrects a finished or abandoned league match, confirmed per MT-7; the outcome
 * kind may change. After the fact the entered outcome is replaced; a live-mode match appends `result.corrected`
 * to its log (ADR-0006: never rewritten) and stores the re-fold (`applyCorrection`, shared with tournament
 * corrections). The watermark is bumped when the match counts for the rating before or after. `reason` stays in
 * the event log, never in a log line; it is required for a live-mode match (`VALIDATION_FAILED` on `reason`)
 * and not kept for one entered after the fact (no log). A tournament match is corrected only through its
 * tournament (`MATCH_MANAGED_BY_TOURNAMENT`, TR-11).
 */
export const correctResult = defineCommand<CorrectResultInput, MatchView>(
  'matches.correctResult',
  CorrectResultInput,
  (deps, ctx, input) => deps.store.read((tx) => decide(tx, deps, ctx, input)),
);

async function decide(
  tx: ReadTx,
  deps: CoreDeps,
  ctx: Ctx,
  input: CorrectResultInput,
): Promise<Result<Decision<MatchView>, AppCoreError>> {
  const found = await requireLeagueMatch(tx, input.matchId);
  if (!found.ok) return found;
  const match = found.value;
  const logReason = checkCorrectable(match, input.reason);
  if (!logReason.ok) return logReason;
  const outcome = checkOutcome(match.rules, input.outcome);
  if (!outcome.ok) return outcome;
  const now = deps.clock.now();
  const players = await matchPlayers(tx, match);
  const stamp = { by: ctx.actor, at: now };
  const confirmation = requireConfirmation({ outcome: outcome.value }, players, input, stamp);
  if (!confirmation.ok) return confirmation;
  const corrected = await applyCorrection(tx, deps, ChangeSet.empty, {
    match,
    outcome: outcome.value,
    logReason: logReason.value,
    confirmation: confirmation.value,
    now,
  });
  if (!corrected.ok) return corrected;

  const ids = { matchId: match.id, leagueId: match.leagueId };
  return ok({
    changes: corrected.value.changes,
    value: toMatchView(corrected.value.match),
    events: [{ type: 'MatchCorrected', ...ids }],
    log: [{ event: 'match.corrected', fields: { ...ids, outcomeKind: outcome.value.kind } }],
  });
}
