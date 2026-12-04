import { z } from 'zod';
import type { MemberView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { playerReader, toPlayerView } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { defineQuery } from '../../shared/use-case.js';
import { leagueReader } from '../league-reader.js';
import { membershipReader, toMemberView } from '../membership-reader.js';

const Input = z.strictObject({ leagueId: z.string().min(1) });

/** `leagues.members`: every membership of a league, removed members included (`active: false`). */
export const listMembers = defineQuery<z.infer<typeof Input>, readonly MemberView[]>(
  'leagues.members',
  Input,
  async (deps, _ctx, input) => {
    const found = await deps.store.read(async (tx) => {
      if ((await leagueReader.get(tx, input.leagueId)) === undefined) return null;
      const meId = await playerReader.meId(tx);
      const memberships = await membershipReader.ofLeague(tx, input.leagueId);
      return Promise.all(
        memberships.map(async (m) => {
          const player = await playerReader.get(tx, m.playerId);
          if (player === undefined) {
            throw new TypeError(`membership ${m.id} refers to a missing player ${m.playerId}`);
          }
          return toMemberView(m, toPlayerView(player, meId));
        }),
      );
    });
    return found === null
      ? err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }))
      : ok(found);
  },
);
