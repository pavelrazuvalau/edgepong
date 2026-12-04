import { MemberInput, type MemberView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { playerReader, toPlayerView } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet, type RecordDraft } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { leagueReader } from '../league-reader.js';
import { membershipReader, toMemberView } from '../membership-reader.js';
import { newMembershipId } from '../new-ids.js';

/**
 * `leagues.addMember` (LG-4): adds a player with role `player`; a removed member is reactivated (same
 * membership, so history and rating continue) and keeps the role they had before removal. Any actor may add:
 * league roles (LG-3, ADR-0009) are enforced from Phase 8, when policies arrive.
 */
export const addMember = defineCommand<MemberInput, MemberView>(
  'leagues.addMember',
  MemberInput,
  async (deps, _ctx, input) => {
    const { league, player, existing, meId } = await deps.store.read(async (tx) => ({
      league: await leagueReader.get(tx, input.leagueId),
      player: await playerReader.get(tx, input.playerId),
      existing: await membershipReader.find(tx, input.leagueId, input.playerId),
      meId: await playerReader.meId(tx),
    }));
    if (league === undefined)
      return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
    if (player === undefined)
      return err(appError('PLAYER_NOT_FOUND', { playerId: input.playerId }));
    if (existing !== undefined && existing.removedAt === null) {
      return err(appError('ALREADY_A_MEMBER', input));
    }

    const now = deps.clock.now();
    let membership: RecordDraft<'membership'>;
    let expectedVersion: number | null = null;
    if (existing === undefined) {
      membership = {
        id: newMembershipId(deps),
        leagueId: league.id,
        playerId: player.id,
        role: 'player',
        removedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    } else {
      const { version, ...fields } = existing;
      expectedVersion = version;
      membership = { ...fields, removedAt: null, updatedAt: now };
    }
    return ok({
      changes: ChangeSet.empty.put('membership', membership, expectedVersion),
      value: toMemberView(membership, toPlayerView(player, meId)),
      events: [],
    });
  },
);
