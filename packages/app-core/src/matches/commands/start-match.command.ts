import { StartMatchInput, type MatchView, type ScoreEvent } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { checkRules, leagueReader, memberPort } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet, type RecordDraft } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { liveState, toMatchView } from '../match-reader.js';
import { newEventId, newEventRecordId, newMatchId } from '../new-ids.js';

/**
 * `matches.start` (MT-1): a live match between two distinct active members, with the league's default rules
 * or the given ones; its log starts with `match.started` as `seq 1`. The commit requires both memberships at
 * the versions read (`ChangeSet.expect`), so a concurrent removal is `CONCURRENT_MODIFICATION`.
 */
export const startMatch = defineCommand<StartMatchInput, MatchView>(
  'matches.start',
  StartMatchInput,
  async (deps, _ctx, input) => {
    if (input.a === input.b) return err(appError('SAME_PLAYER', { playerId: input.a }));
    const { league, a, b } = await deps.store.read(async (tx) => ({
      league: await leagueReader.get(tx, input.leagueId),
      a: await memberPort.activeMember(tx, input.leagueId, input.a),
      b: await memberPort.activeMember(tx, input.leagueId, input.b),
    }));
    if (league === undefined)
      return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
    const notAMember = (playerId: string) =>
      err(appError('NOT_A_MEMBER', { leagueId: input.leagueId, playerId }));
    if (a === undefined) return notAMember(input.a);
    if (b === undefined) return notAMember(input.b);
    const rules = input.rules === undefined ? ok(league.defaultRules) : checkRules(input.rules);
    if (!rules.ok) return rules;

    const now = deps.clock.now();
    const match: RecordDraft<'match'> = {
      id: newMatchId(deps),
      leagueId: league.id,
      a: a.playerId,
      b: b.playerId,
      players: [a.playerId, b.playerId],
      rules: rules.value,
      rated: input.rated,
      mode: 'live',
      status: 'live',
      outcome: null,
      playedAt: now,
      confirmation: null,
      deletedAt: null,
      tournament: null,
      createdAt: now,
      updatedAt: now,
    };
    const started: ScoreEvent = {
      type: 'match.started',
      firstServer: input.firstServer,
      sides: { left: input.leftSide },
    };
    const event: RecordDraft<'matchEvent'> = {
      id: newEventRecordId(deps),
      matchId: match.id,
      seq: 1,
      eventId: newEventId(deps),
      event: started,
      recordedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    return ok({
      // Both memberships are read checks: a removal that commits first makes this start conflict (MT-1).
      changes: ChangeSet.empty
        .expect('membership', a.id, a.version)
        .expect('membership', b.id, b.version)
        .put('match', match, null)
        .put('matchEvent', event, null),
      value: toMatchView(match, liveState(match, [started])),
      events: [],
      log: [{ event: 'match.started', fields: { matchId: match.id, leagueId: league.id } }],
    });
  },
);
