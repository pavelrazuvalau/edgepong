import { ListTournamentsInput, type TournamentSummaryView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { leagueReader } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { defineQuery } from '../../shared/use-case.js';
import { projectFor } from '../project.js';
import { readAround, tournamentsOfLeague, type TournamentRead } from '../tournament-reader.js';
import { toSummaryView } from '../view.js';

/**
 * `tournaments.list` (TR-1): the tournaments of one league in creation order, each with its status, `complete`
 * (projected) and version.
 */
export const listTournaments = defineQuery<ListTournamentsInput, readonly TournamentSummaryView[]>(
  'tournaments.list',
  ListTournamentsInput,
  async (deps, _ctx, input) => {
    const reads = await deps.store.read(async (tx) => {
      if ((await leagueReader.get(tx, input.leagueId)) === undefined) return undefined;
      const reads: TournamentRead[] = [];
      for (const t of await tournamentsOfLeague(tx, input.leagueId)) {
        reads.push(await readAround(tx, t));
      }
      return reads;
    });
    if (reads === undefined) return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
    return ok(reads.map((read) => toSummaryView(read, projectFor(read))));
  },
);
