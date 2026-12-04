import { MemberInput, type MemberView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { playerReader, toPlayerView } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { membershipReader, toMemberView } from '../membership-reader.js';

/**
 * `leagues.removeMember` (LG-4): sets `removedAt`; the member's matches stay. Spec 4a §7 states no permission
 * rule, so any actor may remove.
 */
export const removeMember = defineCommand<MemberInput, MemberView>(
  'leagues.removeMember',
  MemberInput,
  async (deps, _ctx, input) => {
    const { existing, player, meId } = await deps.store.read(async (tx) => ({
      existing: await membershipReader.find(tx, input.leagueId, input.playerId),
      player: await playerReader.get(tx, input.playerId),
      meId: await playerReader.meId(tx),
    }));
    if (existing === undefined || existing.removedAt !== null || player === undefined) {
      return err(appError('NOT_A_MEMBER', input));
    }
    const { version, ...fields } = existing;
    const now = deps.clock.now();
    const removed = { ...fields, removedAt: now, updatedAt: now };
    return ok({
      changes: ChangeSet.empty.put('membership', removed, version),
      value: toMemberView(removed, toPlayerView(player, meId)),
      events: [],
    });
  },
);
