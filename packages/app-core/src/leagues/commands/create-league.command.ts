import { CreateLeagueInput, type LeagueView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { DEFAULT_ELO_PARAMS } from '@edgepong/domain/rating';
import { playerReader } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { toLeagueView } from '../league-reader.js';
import { newLeagueId, newMembershipId } from '../new-ids.js';
import { checkEloParams, checkRules, defaultLeagueRules } from '../validate-settings.js';

/** `leagues.create` (LG-1, RT-1): a league and an owner membership for the acting player. */
export const createLeague = defineCommand<CreateLeagueInput, LeagueView>(
  'leagues.create',
  CreateLeagueInput,
  async (deps, ctx, input) => {
    const rules = checkRules(input.defaultRules ?? defaultLeagueRules());
    if (!rules.ok) return rules;
    const params = checkEloParams(input.eloParams ?? DEFAULT_ELO_PARAMS);
    if (!params.ok) return params;
    const actor = await deps.store.read((tx) => playerReader.get(tx, ctx.actor));
    if (actor === undefined) return err(appError('PLAYER_NOT_FOUND', { playerId: ctx.actor }));

    const now = deps.clock.now();
    const league = {
      id: newLeagueId(deps),
      name: input.name,
      defaultRules: rules.value,
      rating: { calculator: 'elo', params: params.value },
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    } as const;
    const owner = {
      id: newMembershipId(deps),
      leagueId: league.id,
      playerId: actor.id,
      role: 'owner',
      removedAt: null,
      createdAt: now,
      updatedAt: now,
    } as const;
    return ok({
      changes: ChangeSet.empty.put('league', league, null).put('membership', owner, null),
      value: toLeagueView(league, 'owner'),
      events: [],
      log: [{ event: 'league.created', fields: { leagueId: league.id } }],
    });
  },
);
