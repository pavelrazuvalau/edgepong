import { VoidMatchInput, type MatchView } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { toMatchView, voidMatch, type MatchRecord } from '../../matches/index.js';
import { appError, type AppCoreError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { fixtureNotReady } from '../fixture-not-ready.js';
import { projectFor } from '../project.js';
import { requireDrawn } from '../require-drawn.js';
import { touchTournament } from '../touch-tournament.js';
import type { TournamentRead } from '../tournament-reader.js';

/**
 * `tournaments.voidMatch` (spec 4b §5.2): the live match of a fixture, started by mistake, becomes `voided`
 * (`voidMatch`: its scorer gets `MATCH_NOT_LIVE` on the next append); the fixture is pending again. A fixture whose
 * latest match is not live is `MATCH_NOT_LIVE` with that match; one without any kept match is `FIXTURE_NOT_READY`
 * with its projected status (`unknown` when the draw has no such fixture) — there is no match to name. The commit
 * puts the tournament record and the match at the versions read and bumps `tournamentHistory`, so a batch that
 * ends the match first, or any other play, undo or cancel, conflicts.
 */
export const voidFixtureMatch = defineCommand<VoidMatchInput, MatchView>(
  'tournaments.voidMatch',
  VoidMatchInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const found = await requireDrawn(tx, input.tournamentId);
      if (!found.ok) return found;
      const read = found.value;
      const target = liveMatchOf(read, input.fixtureId);
      if (!target.ok) return target;
      const match = target.value;
      const now = deps.clock.now();
      const touched = touchTournament(ChangeSet.empty, read, now).changes;
      const changes = await voidMatch(tx, touched, match, now);
      return ok({
        changes,
        value: toMatchView({ ...match, status: 'voided', updatedAt: now }),
        events: [],
        log: [
          {
            event: 'match.voided',
            fields: { matchId: match.id, tournamentId: read.tournament.id },
          },
        ],
      });
    }),
);

/** The live match of the fixture, or why there is none to void. */
function liveMatchOf(read: TournamentRead, fixtureId: string): Result<MatchRecord, AppCoreError> {
  // Kept linked matches come by fixture id, then match id (UUIDv7: creation order): the last is the latest.
  const ofFixture = read.matches.filter((m) => m.tournament?.fixtureId === fixtureId);
  const live = ofFixture.find((m) => m.status === 'live');
  if (live !== undefined) return ok(live);
  const latest = ofFixture.at(-1);
  if (latest !== undefined) {
    return err(appError('MATCH_NOT_LIVE', { matchId: latest.id, status: latest.status }));
  }
  const fixture = projectFor(read)
    ?.stages.flatMap((s) => s.fixtures)
    .find((f) => f.id === fixtureId);
  return err(fixtureNotReady(fixtureId, fixture?.status, 'no-match'));
}
