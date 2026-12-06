import { ListMatchesInput, type MatchPage } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { leagueReader } from '../../leagues/index.js';
import { playerReader } from '../../players/index.js';
import { appError, type AppCoreError } from '../../shared/app-core-error.js';
import type { ReadTx } from '../../shared/store.js';
import { defineQuery } from '../../shared/use-case.js';
import type { MatchRecord } from '../match.record.js';
import { matchReader, readView } from '../match-reader.js';
import { shownRated } from '../ratability.js';

type Position = Pick<MatchRecord, 'playedAt' | 'id'>;

/** Newest first: `playedAt` desc, then id desc (ids are UUID v7, so a later id was created later). */
const newestFirst = (x: Position, y: Position): number =>
  y.playedAt - x.playedAt || (x.id < y.id ? 1 : x.id > y.id ? -1 : 0);

/** The filters of `input`: player (either side), `rated` as the view shows it, and the period with inclusive bounds. */
const fits = (m: MatchRecord, { playerId, rated, from, to }: ListMatchesInput): boolean =>
  (playerId === undefined || m.a === playerId || m.b === playerId) &&
  (rated === undefined || shownRated(m) === rated) &&
  (from === undefined || m.playedAt >= from) &&
  (to === undefined || m.playedAt <= to);

/**
 * `matches.list` (MT-5): a page of match history, deleted matches excluded, newest first — of a league
 * (`byLeague`), or of one player across every league when only `playerId` is given (the multi-entry
 * `byPlayer` index). Filters by player (either side), `rated` and period (`from`/`to` inclusive on
 * `playedAt`). The cursor `before` is a match id: the page starts after its position, which a deleted cursor
 * match keeps, so paging stays stable for equal `playedAt`. An unknown league is `LEAGUE_NOT_FOUND`, an unknown
 * player listed alone `PLAYER_NOT_FOUND`; a cursor that is not a match of the listed league (or player) is
 * `MATCH_NOT_FOUND`.
 */
export const listMatches = defineQuery<ListMatchesInput, MatchPage>(
  'matches.list',
  ListMatchesInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const scope = await scopeOf(tx, input);
      if (!scope.ok) return scope;
      let after: Position | null = null;
      if (input.before !== undefined) {
        const cursor = await matchReader.get(tx, input.before);
        if (cursor === undefined || !scope.value.holds(cursor)) {
          return err(appError('MATCH_NOT_FOUND', { matchId: input.before }));
        }
        after = cursor;
      }
      const selected = (await scope.value.matches())
        .filter(
          (m) =>
            m.deletedAt === null && fits(m, input) && (after === null || newestFirst(after, m) < 0),
        )
        .sort(newestFirst);
      const page = selected.slice(0, input.limit);
      const last = page.at(-1);
      const next = selected.length > input.limit && last !== undefined ? last.id : null;
      const matches = [];
      for (const m of page) matches.push(await readView(tx, m));
      return ok({ matches, next });
    }),
);

/** The matches a list reads from, and whether a cursor match belongs to them. */
interface Scope {
  matches(): Promise<readonly MatchRecord[]>;
  holds(m: MatchRecord): boolean;
}

/** A league's matches when `leagueId` is given, else every match of `playerId` (the schema needs one). */
async function scopeOf(
  tx: ReadTx,
  { leagueId, playerId }: ListMatchesInput,
): Promise<Result<Scope, AppCoreError>> {
  if (leagueId !== undefined) {
    const league = await leagueReader.get(tx, leagueId);
    if (league === undefined) return err(appError('LEAGUE_NOT_FOUND', { leagueId }));
    return ok({
      matches: () => tx.byIndex('match', 'byLeague', league.id),
      holds: (m) => m.leagueId === league.id,
    });
  }
  if (playerId === undefined) {
    throw new TypeError('ListMatchesInput lets through neither leagueId nor playerId');
  }
  if ((await playerReader.get(tx, playerId)) === undefined) {
    return err(appError('PLAYER_NOT_FOUND', { playerId }));
  }
  return ok({
    matches: () => tx.byIndex('match', 'byPlayer', playerId),
    holds: (m) => m.a === playerId || m.b === playerId,
  });
}
