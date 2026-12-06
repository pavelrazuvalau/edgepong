import { RecordResultInput, type MatchView } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import {
  checkRules,
  leagueReader,
  memberPort,
  type MembershipRecord,
} from '../../leagues/index.js';
import { appError, type AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet, type RecordDraft } from '../../shared/change-set.js';
import type { CoreDeps } from '../../shared/deps.js';
import type { Ctx } from '../../shared/ctx.js';
import type { LeagueId } from '../../shared/ids.js';
import type { ReadTx } from '../../shared/store.js';
import { defineCommand, type Decision } from '../../shared/use-case.js';
import { checkOutcome } from '../check-outcome.js';
import { requireConfirmation } from '../confirmation.js';
import { bumpHistory } from '../history.js';
import { matchPlayers } from '../match-players.js';
import { toMatchView } from '../match-reader.js';
import { newMatchId } from '../new-ids.js';
import { countsForRating } from '../ratability.js';

/**
 * `matches.recordResult` (MT-2, MT-3): a result entered after the fact between two distinct active members,
 * judged by the domain's `validateOutcome` against the league's default rules or the given ones, confirmed
 * per MT-7. The outcome as entered is level 0 (spec 4a §5.4). Every outcome kind is stored as `finished`:
 * the spec gives an after-the-fact match no other end state. The commit requires both memberships at the
 * versions read (`ChangeSet.expect`), so a concurrent removal is `CONCURRENT_MODIFICATION`.
 */
export const recordResult = defineCommand<RecordResultInput, MatchView>(
  'matches.recordResult',
  RecordResultInput,
  async (deps, ctx, input) => {
    if (input.a === input.b) return err(appError('SAME_PLAYER', { playerId: input.a }));
    return deps.store.read((tx) => decide(tx, deps, ctx, input));
  },
);

async function decide(
  tx: ReadTx,
  deps: CoreDeps,
  ctx: Ctx,
  input: RecordResultInput,
): Promise<Result<Decision<MatchView>, AppCoreError>> {
  const league = await leagueReader.get(tx, input.leagueId);
  if (league === undefined) return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
  const memberships = await activeMembers(tx, league.id, [input.a, input.b]);
  if (!memberships.ok) return memberships;
  const rules = input.rules === undefined ? ok(league.defaultRules) : checkRules(input.rules);
  if (!rules.ok) return rules;
  const outcome = checkOutcome(rules.value, input.outcome);
  if (!outcome.ok) return outcome;
  const [a, b] = await matchPlayers(tx, input);
  const now = deps.clock.now();
  const confirmation = requireConfirmation({ outcome: outcome.value }, [a, b], input, {
    by: ctx.actor,
    at: now,
  });
  if (!confirmation.ok) return confirmation;

  const playedAt = input.playedAt ?? now;
  const match: RecordDraft<'match'> = {
    id: newMatchId(deps),
    leagueId: league.id,
    a: a.id,
    b: b.id,
    players: [a.id, b.id],
    rules: rules.value,
    rated: input.rated,
    mode: 'after-the-fact',
    status: 'finished',
    outcome: outcome.value,
    playedAt,
    endedAt: playedAt,
    confirmation: confirmation.value,
    deletedAt: null,
    tournament: null,
    createdAt: now,
    updatedAt: now,
  };
  // Both memberships are read checks: a removal that commits first makes this result conflict (MT-2).
  let changes = memberships.value
    .reduce((set, m) => set.expect('membership', m.id, m.version), ChangeSet.empty)
    .put('match', match, null);
  if (countsForRating(match)) changes = await bumpHistory(tx, changes, league.id, now);
  const fields = {
    matchId: match.id,
    leagueId: league.id,
    status: match.status,
    rated: match.rated,
  };
  return ok({
    changes,
    value: toMatchView(match),
    events: [{ type: 'MatchFinished', leagueId: league.id, matchId: match.id }],
    log: [{ event: 'match.finished', fields }],
  });
}

/** The active memberships of `playerIds` in the league, or `NOT_A_MEMBER` for the first one that is not. */
async function activeMembers(
  tx: ReadTx,
  leagueId: LeagueId,
  playerIds: readonly string[],
): Promise<Result<readonly MembershipRecord[], AppCoreError>> {
  const memberships: MembershipRecord[] = [];
  for (const playerId of playerIds) {
    const membership = await memberPort.activeMember(tx, leagueId, playerId);
    if (membership === undefined) return err(appError('NOT_A_MEMBER', { leagueId, playerId }));
    memberships.push(membership);
  }
  return ok(memberships);
}
