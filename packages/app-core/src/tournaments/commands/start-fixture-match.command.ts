import { FixtureMatchInput, type MatchView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import {
  bumpMatchHistories,
  linkedMatchDraft,
  liveState,
  startedEvent,
  toMatchView,
} from '../../matches/index.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { fixtureToPlay } from '../fixture-to-play.js';
import { touchTournament } from '../touch-tournament.js';

/**
 * `tournaments.startMatch` (TR-8, spec 4b §5.2): a live match for a pending fixture (`fixtureToPlay`), its log
 * started with `match.started`; `matches.appendEvents` then scores it unchanged. Players need not be active league
 * members any more (the field froze at the draw). The commit puts the tournament record at the version read
 * (`touchTournament`) and bumps `tournamentHistory`: a start, record or void for this tournament decided from the
 * same snapshot conflicts, and so does an undo draw or a cancel, whichever commits first.
 */
export const startFixtureMatch = defineCommand<FixtureMatchInput, MatchView>(
  'tournaments.startMatch',
  FixtureMatchInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await fixtureToPlay(tx, input.tournamentId, input.fixtureId);
      if (!found.ok) return found;
      const { read, a, b, rules, link } = found.value;
      const { tournament } = read;
      const now = deps.clock.now();
      const match = linkedMatchDraft(deps, {
        leagueId: tournament.leagueId,
        a,
        b,
        rules,
        rated: tournament.rated,
        link,
        playedAt: now,
        now,
        mode: 'live',
        outcome: null,
        confirmation: null,
      });
      const event = startedEvent(deps, match.id, input, now);
      const touched = touchTournament(ChangeSet.empty, read, now)
        .changes.put('match', match, null)
        .put('matchEvent', event, null);
      const changes = await bumpMatchHistories(tx, touched, { before: null, after: match, now });
      const fields = {
        matchId: match.id,
        leagueId: tournament.leagueId,
        tournamentId: tournament.id,
        fixtureId: link.fixtureId,
      };
      return ok({
        changes,
        value: toMatchView(match, liveState(match, [event.event])),
        events: [],
        log: [{ event: 'match.started', fields }],
      });
    }),
);
