import { RefreshRatingInput, type RefreshRatingOutput } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { leagueReader } from '../../leagues/index.js';
import { appError, type AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { ReadTx } from '../../shared/store.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import { isCurrent } from '../current-ratings.js';
import { paramsHash, project } from '../project.js';
import { history } from '../rated-history-port.js';

type Outcome = Result<Decision<RefreshRatingOutput>, AppCoreError>;

/**
 * `rating.refresh` (RT-2, spec 4a §5.3): recomputes a league's rating from its history when the stored
 * projection is stale (watermark or params hash), or always with `full: true`, and replaces the league's
 * entries and standings and its `ratingState` in one change set. The state is written with the read version
 * expected, so of two refreshes from one snapshot the second is `CONCURRENT_MODIFICATION`, never retried in the
 * core (spec 4a §5.2). The winner may have read an older history than the loser (it read before a later result
 * committed): the projection then stays stale — queries recompute and report `fresh: false` — until the next
 * refresh. A current league writes and logs nothing.
 */
export const refreshRating = defineCommand<RefreshRatingInput, RefreshRatingOutput>(
  'rating.refresh',
  RefreshRatingInput,
  (deps, _ctx, input) => deps.store.read((tx) => decide(tx, deps, input)),
);

async function decide(tx: ReadTx, deps: CoreDeps, input: RefreshRatingInput): Promise<Outcome> {
  const league = await leagueReader.get(tx, input.leagueId);
  if (league === undefined) return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
  const rated = await history.load(tx, league.id);
  const state = await tx.get('ratingState', league.id);
  if (!input.full && isCurrent(state, rated.version, paramsHash(league.rating))) {
    return ok({ changes: ChangeSet.empty, value: { refreshed: false }, events: [] });
  }
  const now = deps.clock.now();
  const stamps = { createdAt: now, updatedAt: now };
  const projection = project(league, rated);
  const changes = ChangeSet.empty
    .replaceScope(
      'ratingEntry',
      league.id,
      projection.entries.map((e) => ({ ...e, ...stamps })),
    )
    .replaceScope(
      'ratingStanding',
      league.id,
      projection.standings.map((s) => ({ ...s, ...stamps })),
    )
    .put(
      'ratingState',
      { ...projection.state, createdAt: state?.createdAt ?? now, updatedAt: now },
      state?.version ?? null,
    );
  return ok({
    changes,
    value: { refreshed: true },
    events: [],
    log: [
      {
        event: 'rating.refreshed',
        fields: { leagueId: league.id, matches: rated.matches.length, full: input.full },
      },
    ],
  });
}
