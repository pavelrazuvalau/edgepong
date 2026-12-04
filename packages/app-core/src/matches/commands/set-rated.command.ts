import { SetRatedInput, type MatchView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { bumpHistory } from '../history.js';
import { readView } from '../match-reader.js';
import { countsForRating } from '../ratability.js';
import { requireMatch } from '../require-match.js';

/**
 * `matches.setRated` (MT-3): makes a match rated or friendly after the fact. The watermark is bumped only when
 * this changes whether the match counts for the rating; setting the current value writes and reports nothing.
 */
export const setRated = defineCommand<SetRatedInput, MatchView>(
  'matches.setRated',
  SetRatedInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireMatch(tx, input.matchId);
      if (!found.ok) return found;
      const { version, ...match } = found.value;
      if (match.rated === input.rated) {
        return ok({ changes: ChangeSet.empty, value: await readView(tx, match), events: [] });
      }
      const now = deps.clock.now();
      const toggled = { ...match, rated: input.rated, updatedAt: now };
      let changes = ChangeSet.empty.put('match', toggled, version);
      if (countsForRating(match) !== countsForRating(toggled)) {
        changes = await bumpHistory(tx, changes, match.leagueId, now);
      }
      return ok({
        changes,
        value: await readView(tx, toggled),
        events: [{ type: 'MatchRatedChanged', leagueId: match.leagueId, matchId: match.id }],
      });
    }),
);
