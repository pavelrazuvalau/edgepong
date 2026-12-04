import { EmptyInput, type LeagueView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { defineQuery } from '../../shared/use-case.js';
import { leagueReader, toLeagueView } from '../league-reader.js';
import { membershipReader } from '../membership-reader.js';

/** `leagues.list`: every league, with the acting player's role (`myRole`, null without an active membership). */
export const listLeagues = defineQuery<EmptyInput, readonly LeagueView[]>(
  'leagues.list',
  EmptyInput,
  async (deps, ctx) =>
    ok(
      await deps.store.read(async (tx) => {
        const leagues = await leagueReader.list(tx);
        return Promise.all(
          leagues.map(async (l) =>
            toLeagueView(l, await membershipReader.activeRole(tx, l.id, ctx.actor)),
          ),
        );
      }),
    ),
);
