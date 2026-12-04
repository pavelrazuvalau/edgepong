import { ok, type PlayerId, type Result } from '@edgepong/domain';
import { isRatable, type OverState } from '@edgepong/domain/scoring';
import { playerReader } from '../players/index.js';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { ChangeSet, RecordDraft } from '../shared/change-set.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import { requireConfirmation } from './confirmation.js';
import { bumpHistory } from './history.js';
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
 * Adds the end of a live match to `changes` (spec 4a §5.3, §7): the folded status and outcome with the MT-7
 * confirmation on the match, and a watermark bump when the result counts for the rating.
 */
export async function finishMatch(
  tx: ReadTx,
  changes: ChangeSet,
  { match, state, confirmation: given, actor, now }: Finish,
): Promise<Result<{ changes: ChangeSet; match: RecordDraft<'match'> }, AppCoreError>> {
  const players = [await playerOf(tx, match.a), await playerOf(tx, match.b)];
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
    confirmation: confirmation.value,
    updatedAt: now,
  };
  let next = changes.put('match', finished, version);
  if (match.rated && state.outcome !== null && isRatable(state.outcome)) {
    next = await bumpHistory(tx, next, match.leagueId, now);
  }
  return ok({ changes: next, match: finished });
}

/** A player the match names; a missing one is a dangling level-0 reference (corrupt data). */
async function playerOf(tx: ReadTx, id: string) {
  const player = await playerReader.get(tx, id);
  if (player === undefined) {
    throw new StorageError('STORAGE_CORRUPTED', {
      kind: 'player',
      id,
      reason: 'dangling-reference',
    });
  }
  return player;
}
