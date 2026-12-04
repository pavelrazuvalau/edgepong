import { ListMembersInput, type MemberView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { playerReader, toPlayerView } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { defineQuery } from '../../shared/use-case.js';
import { leagueReader } from '../league-reader.js';
import { membershipReader, toMemberView } from '../membership-reader.js';

/**
 * `leagues.members`: every membership of a league, removed members included (`active: false`). A membership
 * whose player is missing is corrupt data: `STORAGE_CORRUPTED` (spec 4a §5.4).
 */
export const listMembers = defineQuery<ListMembersInput, readonly MemberView[]>(
  'leagues.members',
  ListMembersInput,
  async (deps, _ctx, input) => {
    const found = await deps.store.read(async (tx) => {
      if ((await leagueReader.get(tx, input.leagueId)) === undefined) return null;
      const meId = await playerReader.meId(tx);
      const memberships = await membershipReader.ofLeague(tx, input.leagueId);
      return Promise.all(
        memberships.map(async (m) =>
          toMemberView(m, toPlayerView(await playerReader.referenced(tx, m.playerId), meId)),
        ),
      );
    });
    return found === null
      ? err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }))
      : ok(found);
  },
);
