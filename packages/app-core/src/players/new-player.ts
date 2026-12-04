import type { CreatePlayerInput } from '@edgepong/contracts';
import { parsePlayerId } from '@edgepong/domain';
import type { RecordDraft } from '../shared/change-set.js';
import type { CoreDeps } from '../shared/deps.js';

/** A new player record (not yet written) from validated input. */
export function newPlayer(
  deps: Pick<CoreDeps, 'clock' | 'ids'>,
  input: CreatePlayerInput,
): RecordDraft<'player'> {
  const id = parsePlayerId(deps.ids.next());
  if (id === null) throw new TypeError('IdGenerator returned an id that is not a UUID v7');
  const now = deps.clock.now();
  return {
    id,
    displayName: input.displayName,
    color: input.color,
    initials: input.initials,
    accountId: null,
    createdAt: now,
    updatedAt: now,
  };
}
