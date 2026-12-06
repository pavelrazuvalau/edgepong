import { err, ok, type Result } from '@edgepong/domain';
import type { EntryId, Fixture, TournamentProjection } from '@edgepong/domain/tournament';
import { occupies } from '../matches/index.js';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import { fixtureNotReady } from './fixture-not-ready.js';
import type { TournamentRead } from './tournament-reader.js';

/** A pending fixture: both sides are entries (`entryId` = player id). */
export type PendingFixture = Fixture & { readonly a: EntryId; readonly b: EntryId };

/** The entries out of the event: withdrawn by hand (TR-10) or event-disqualified in the projection (TR-12). */
function outOfEvent(read: TournamentRead, projection: TournamentProjection): ReadonlySet<string> {
  const rows = [...projection.stages.flatMap((s) => s.standings), ...projection.finalStandings];
  return new Set<string>([
    ...read.entries.flatMap((e) => (e.withdrawnAt === null ? [] : [e.playerId])),
    ...rows.flatMap((r) => (r.disqualified ? [r.entryId] : [])),
  ]);
}

/**
 * The fixture `fixtureId` when a match may be played for it (spec 4b §5.2): it is among the projection's `pending`
 * fixtures, neither side is out of the event and no linked match holds it (`occupies`: live, or ended with a
 * result). Else `FIXTURE_NOT_READY` with its projected status (`unknown` when the draw has no such fixture) — for a
 * pending fixture with a side out (withdrawn or event-disqualified while a live match held it: the derivation
 * leaves such a fixture alone, §5.4) `status: 'ready', reason: 'side-out'` and that side's `playerId`, checked
 * before the holder — or `FIXTURE_HAS_MATCH` with the match that holds it.
 */
export function requirePending(
  read: TournamentRead,
  projection: TournamentProjection,
  fixtureId: string,
): Result<PendingFixture, AppCoreError> {
  const fixture = projection.stages.flatMap((s) => s.fixtures).find((f) => f.id === fixtureId);
  if (fixture === undefined) return err(fixtureNotReady(fixtureId, undefined, 'not-pending'));
  const pending = projection.stages.some((s) => s.pending.some((f) => f.id === fixtureId));
  const { a, b } = fixture;
  // A pending fixture has both sides (the format's contract); the null checks only narrow the type.
  if (!pending || a === null || b === null) {
    return err(fixtureNotReady(fixtureId, fixture.status, 'not-pending'));
  }
  const out = outOfEvent(read, projection);
  const outSide = [a, b].find((side) => out.has(side));
  if (outSide !== undefined) {
    return err(
      appError('FIXTURE_NOT_READY', {
        fixtureId,
        reason: 'side-out',
        status: 'ready',
        playerId: outSide,
      }),
    );
  }
  const holder = read.matches.find((m) => m.tournament?.fixtureId === fixtureId && occupies(m));
  if (holder !== undefined) {
    return err(appError('FIXTURE_HAS_MATCH', { fixtureId, matchId: holder.id }));
  }
  return ok({ ...fixture, a, b });
}
