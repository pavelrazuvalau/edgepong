import type { LeagueView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { z } from 'zod';
import { defineQuery } from '../../shared/use-case.js';
import { leagueReader, toLeagueView } from '../league-reader.js';
import { membershipReader } from '../membership-reader.js';

/** `leagues.list`: every league, with the acting player's role (`myRole`, null without an active membership). */
export const listLeagues = defineQuery<unknown, readonly LeagueView[]>(
  'leagues.list',
  z.unknown(),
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
