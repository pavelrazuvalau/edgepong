import { CorrectResultInput, type MatchOutcome, type MatchView } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { appError, type AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet, type RecordDraft } from '../../shared/change-set.js';
import type { Ctx } from '../../shared/ctx.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { ReadTx } from '../../shared/store.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import { checkOutcome } from '../check-outcome.js';
import { requireConfirmation } from '../confirmation.js';
import { foldBatch } from '../fold-batch.js';
import { bumpHistory } from '../history.js';
import type { MatchRecord } from '../match.record.js';
import { matchPlayers } from '../match-players.js';
import { matchReader, toMatchView } from '../match-reader.js';
import { newEventId, newEventRecordId } from '../new-ids.js';
import { countsForRating } from '../ratability.js';
import { requireMatch } from '../require-match.js';

type Corrected = Result<
  {
    readonly changes: ChangeSet;
    readonly status: MatchRecord['status'];
    readonly outcome: MatchOutcome;
  },
  AppCoreError
>;

/**
 * `matches.correctResult` (MT-4): corrects a finished or abandoned match, confirmed per MT-7; the outcome kind
 * may change. After the fact the entered outcome is replaced; a live-mode match appends `result.corrected` to
 * its log (ADR-0006: never rewritten) and stores the re-fold. The watermark is bumped when the match counts
 * for the rating before or after. `reason` stays in the event log, never in a log line; it is required for a
 * live-mode match (`VALIDATION_FAILED` on `reason`) and not kept for one entered after the fact (no log).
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
  const found = await requireMatch(tx, input.matchId);
  if (!found.ok) return found;
  const { version, ...match } = found.value;
  if (match.status === 'live') {
    return err(appError('MATCH_NOT_FINISHED', { matchId: match.id, status: match.status }));
  }
  // The reason is kept only in a live match's log (`result.corrected`), so it is required for a live match:
  // the contract leaves it optional because a match entered after the fact has no place to keep it (`null`).
  const logReason = match.mode === 'live' ? input.reason : null;
  if (logReason === undefined) {
    return err(
      appError('VALIDATION_FAILED', { issues: [{ path: 'reason', issue: 'invalid_type' }] }),
    );
  }
  const outcome = checkOutcome(match.rules, input.outcome);
  if (!outcome.ok) return outcome;
  const now = deps.clock.now();
  const players = await matchPlayers(tx, match);
  const stamp = { by: ctx.actor, at: now };
  const confirmation = requireConfirmation({ outcome: outcome.value }, players, input, stamp);
  if (!confirmation.ok) return confirmation;
  const result =
    logReason !== null
      ? await appendCorrection(tx, deps, found.value, {
          outcome: outcome.value,
          reason: logReason,
          now,
        })
      : ok({ changes: ChangeSet.empty, status: 'finished' as const, outcome: outcome.value });
  if (!result.ok) return result;

  const { changes: appended, status } = result.value;
  const corrected: RecordDraft<'match'> = {
    ...match,
    status,
    outcome: result.value.outcome,
    confirmation: confirmation.value,
    updatedAt: now,
  };
  let changes = appended.put('match', corrected, version);
  if (countsForRating(match) || countsForRating(corrected)) {
    changes = await bumpHistory(tx, changes, match.leagueId, now);
  }
  const ids = { matchId: match.id, leagueId: match.leagueId };
  return ok({
    changes,
    value: toMatchView(corrected),
    events: [{ type: 'MatchCorrected', ...ids }],
    log: [
      {
        event: 'match.corrected',
        fields: { ...ids, outcomeKind: result.value.outcome.kind },
      },
    ],
  });
}

/** Appends `result.corrected` after the stored log and folds the whole log again (level 1, spec 4a §5.4). */
async function appendCorrection(
  tx: ReadTx,
  deps: CoreDeps,
  match: MatchRecord,
  correction: { readonly outcome: MatchOutcome; readonly reason: string; readonly now: number },
): Promise<Corrected> {
  const { outcome, reason, now } = correction;
  const stored = await matchReader.events(tx, match.id);
  const event = { type: 'result.corrected', outcome, reason } as const;
  const eventId = newEventId(deps);
  const state = foldBatch(match, stored, [{ eventId, event, index: 0 }]);
  if (!state.ok) return state;
  if (state.value.status === 'in-progress' || state.value.outcome === null) {
    throw new TypeError(`match ${match.id}: result.corrected must end the match with an outcome`);
  }
  const changes = ChangeSet.empty.put(
    'matchEvent',
    {
      id: newEventRecordId(deps),
      matchId: match.id,
      seq: stored.length + 1,
      eventId,
      event,
      recordedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    null,
  );
  return ok({ changes, status: state.value.status, outcome: state.value.outcome });
}
