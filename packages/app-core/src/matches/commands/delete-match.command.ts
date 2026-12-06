import { DeleteMatchInput } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { bumpHistory } from '../history.js';
import { countsForRating } from '../ratability.js';
import { requireLeagueMatch } from '../require-match.js';

/**
 * `matches.delete` (MT-4): a league match in any status, a live one started by mistake included, gets
 * `deletedAt` and leaves the history and the rating. The watermark is bumped when the match counted for the
 * rating. A tournament match is `MATCH_MANAGED_BY_TOURNAMENT` (spec 4b §5.2).
 */
export const deleteMatch = defineCommand<DeleteMatchInput, void>(
  'matches.delete',
  DeleteMatchInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireLeagueMatch(tx, input.matchId);
      if (!found.ok) return found;
      const { version, ...match } = found.value;
      const now = deps.clock.now();
      let changes = ChangeSet.empty.put(
        'match',
        { ...match, deletedAt: now, updatedAt: now },
        version,
      );
      if (countsForRating(match)) changes = await bumpHistory(tx, changes, match.leagueId, now);
      const ids = { matchId: match.id, leagueId: match.leagueId };
      return ok({
        changes,
        value: undefined,
        events: [{ type: 'MatchDeleted', ...ids }],
        log: [{ event: 'match.deleted', fields: ids }],
      });
    }),
);
