import { CreateTournamentInput, type TournamentView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { leagueReader } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { checkDateOrder } from '../check-dates.js';
import { newTournamentId } from '../new-ids.js';
import { checkPlan } from '../plan-check.js';
import { toTournamentView } from '../view.js';

/**
 * `tournaments.create` (TR-1): a draft in a league — name, dates (`endsOn ≥ startsOn`), `rated` and a plan the
 * domain accepts. Any actor may create: league roles (LG-3, ADR-0009) are enforced from Phase 8.
 */
export const createTournament = defineCommand<CreateTournamentInput, TournamentView>(
  'tournaments.create',
  CreateTournamentInput,
  async (deps, ctx, input) => {
    const startsOn = input.startsOn ?? null;
    const endsOn = input.endsOn ?? null;
    const dates = checkDateOrder(startsOn, endsOn, 'endsOn');
    if (!dates.ok) return dates;
    const plan = checkPlan(input.plan);
    if (!plan.ok) return plan;
    const league = await deps.store.read((tx) => leagueReader.get(tx, input.leagueId));
    if (league === undefined) {
      return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
    }

    const now = deps.clock.now();
    const tournament = {
      id: newTournamentId(deps),
      leagueId: league.id,
      name: input.name,
      startsOn,
      endsOn,
      rated: input.rated,
      plan: plan.value,
      status: 'draft',
      draw: null,
      createdBy: ctx.actor,
      createdAt: now,
      updatedAt: now,
    } as const;
    const read = {
      tournament: { ...tournament, version: 1 },
      entries: [],
      matches: [],
      history: 0,
    };
    return ok({
      changes: ChangeSet.empty.put('tournament', tournament, null),
      value: toTournamentView(read, null),
      events: [],
      log: [
        {
          event: 'tournament.created',
          fields: { tournamentId: tournament.id, leagueId: league.id },
        },
      ],
    });
  },
);
