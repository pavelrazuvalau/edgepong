import { ok, type PlayerId, type Result } from '@edgepong/domain';
import type { OverState } from '@edgepong/domain/scoring';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { ChangeSet, RecordDraft } from '../shared/change-set.js';
import type { ReadTx } from '../shared/store.js';
import { requireConfirmation } from './confirmation.js';
import { bumpMatchHistories } from './history.js';
import { matchPlayers } from './match-players.js';
import type { MatchRecord } from './match.record.js';

/** A live match whose fold is over, and what its finishing command brings. */
export interface Finish {
  readonly match: MatchRecord;
  readonly state: OverState;
  readonly confirmation: { readonly confirmed: true } | undefined;
  /** The acting player (MT-7 `confirmation.by`) and the time of the command. */
  readonly actor: PlayerId;
  readonly now: number;
}

/**
 * Adds the end of a live match to `changes` (spec 4a §5.3, §7): the folded status and outcome, `endedAt` = now
 * when there is an outcome, with the MT-7
 * confirmation on the match, a watermark bump when the result counts for the rating, and a tournament watermark
 * bump when the match is linked (spec 4b §5.2).
 */
export async function finishMatch(
  tx: ReadTx,
  changes: ChangeSet,
  { match, state, confirmation: given, actor, now }: Finish,
): Promise<Result<{ changes: ChangeSet; match: RecordDraft<'match'> }, AppCoreError>> {
  const players = await matchPlayers(tx, match);
  const confirmation = requireConfirmation(
    state,
    players,
    { confirmation: given },
    { by: actor, at: now },
  );
  if (!confirmation.ok) return confirmation;
  const { version, ...fields } = match;
  const finished: RecordDraft<'match'> = {
    ...fields,
    status: state.status,
    outcome: state.outcome,
    endedAt: state.outcome === null ? null : now,
    confirmation: confirmation.value,
    updatedAt: now,
  };
  const next = changes.put('match', finished, version);
  return ok({
    changes: await bumpMatchHistories(tx, next, { before: match, after: finished, now }),
    match: finished,
  });
}
