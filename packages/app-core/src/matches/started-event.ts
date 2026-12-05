import type { ScoreEvent } from '@edgepong/contracts';
import type { MatchId } from '@edgepong/domain';
import type { RecordDraft } from '../shared/change-set.js';
import type { CoreDeps } from '../shared/deps.js';
import { newEventId, newEventRecordId } from './new-ids.js';

/** Who serves first and which side starts on the left: what `match.started` records. */
export interface StartSides {
  readonly firstServer: 'A' | 'B';
  readonly leftSide: 'A' | 'B';
}

/** The first entry of a live match's log (`seq 1`): `match.started` with an event id the core mints. */
export function startedEvent(
  deps: Pick<CoreDeps, 'ids'>,
  matchId: MatchId,
  { firstServer, leftSide }: StartSides,
  now: number,
): RecordDraft<'matchEvent'> {
  const event: ScoreEvent = { type: 'match.started', firstServer, sides: { left: leftSide } };
  return {
    id: newEventRecordId(deps),
    matchId,
    seq: 1,
    eventId: newEventId(deps),
    event,
    recordedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}
