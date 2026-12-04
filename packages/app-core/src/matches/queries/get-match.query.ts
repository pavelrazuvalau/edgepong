import { GetMatchInput, type MatchView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { defineQuery } from '../../shared/use-case.js';
import { readView } from '../match-reader.js';
import { requireMatch } from '../require-match.js';

/**
 * `matches.get` (MT-5): one match as shown; a live one carries the fold of its log. A deleted match is
 * `MATCH_DELETED`, as for the commands, so a stale link tells "gone" from "never existed".
 */
export const getMatch = defineQuery<GetMatchInput, MatchView>(
  'matches.get',
  GetMatchInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireMatch(tx, input.matchId);
      return found.ok ? ok(await readView(tx, found.value)) : found;
    }),
);
