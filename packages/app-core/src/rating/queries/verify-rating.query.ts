import { VerifyInput, type VerifyMismatch, type VerifyView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { leagueReader } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { canonicalJson } from '../../shared/canonical-json.js';
import type { RecordKind } from '../../shared/records.js';
import { defineQuery } from '../../shared/use-case.js';
import { entryFields, project, standingFields, stateFields } from '../project.js';
import { history } from '../rated-history-port.js';

type Projected = { readonly id: string } & object;

/**
 * `rating.verify` (spec 4a §5.4): compares the stored rating projection of a league (level 2) with a full
 * recompute from its history and reports every record that is missing, extra or different, by kind and id
 * (entries, then standings, then the `ratingState` watermark; each by id). A stale projection is reported
 * too: it differs from the recompute until the next refresh. Never writes.
 */
export const verifyRating = defineQuery<VerifyInput, VerifyView>(
  'rating.verify',
  VerifyInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const league = await leagueReader.get(tx, input.leagueId);
      if (league === undefined) {
        return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
      }
      const rated = await history.load(tx, league.id);
      const want = project(league, rated);
      const entries = await tx.byIndex('ratingEntry', 'byLeague', league.id);
      const standings = await tx.byIndex('ratingStanding', 'byLeague', league.id);
      const state = await tx.get('ratingState', league.id);
      const mismatches = [
        ...compare('ratingEntry', want.entries, entries.map(entryFields)),
        ...compare('ratingStanding', want.standings, standings.map(standingFields)),
        // Without history and without a projection there is nothing to compare.
        ...(state === undefined && rated.version === 0
          ? []
          : compare('ratingState', [want.state], state === undefined ? [] : [stateFields(state)])),
      ];
      return ok({ leagueId: league.id, ok: mismatches.length === 0, mismatches });
    }),
);

/** The ids of `kind` that are only in `want`, only in `stored`, or different in both; sorted by id. */
function compare(
  kind: RecordKind,
  want: readonly Projected[],
  stored: readonly Projected[],
): VerifyMismatch[] {
  const wanted = new Map(want.map((r) => [r.id, canonicalJson(r)]));
  const found = new Map(stored.map((r) => [r.id, canonicalJson(r)]));
  const ids = [...new Set([...wanted.keys(), ...found.keys()])].sort();
  return ids.filter((id) => wanted.get(id) !== found.get(id)).map((id) => ({ level: 2, kind, id }));
}
