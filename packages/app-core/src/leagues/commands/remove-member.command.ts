import { MemberInput, type MemberView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { playerReader, toPlayerView } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { membershipReader, toMemberView } from '../membership-reader.js';

/**
 * `leagues.removeMember` (LG-4): sets `removedAt`; the member's matches stay. Any actor may remove: league
 * roles (LG-3, ADR-0009) are enforced from Phase 8, when policies arrive. A membership whose player is missing is corrupt data: `STORAGE_CORRUPTED`.
 */
export const removeMember = defineCommand<MemberInput, MemberView>(
  'leagues.removeMember',
  MemberInput,
  async (deps, _ctx, input) => {
    const found = await deps.store.read(async (tx) => {
      const existing = await membershipReader.find(tx, input.leagueId, input.playerId);
      if (existing === undefined || existing.removedAt !== null) return undefined;
      return {
        existing,
        player: await playerReader.referenced(tx, existing.playerId),
        meId: await playerReader.meId(tx),
      };
    });
    if (found === undefined) return err(appError('NOT_A_MEMBER', input));
    const { existing, player, meId } = found;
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
