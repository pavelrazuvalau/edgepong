import { err, ok, type Result } from '@edgepong/domain';
import type { EntryId, Fixture, TournamentProjection } from '@edgepong/domain/tournament';
import { occupies } from '../matches/index.js';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import type { TournamentRead } from './tournament-reader.js';

/** A pending fixture: both sides are entries (`entryId` = player id). */
export type PendingFixture = Fixture & { readonly a: EntryId; readonly b: EntryId };

/**
 * The fixture `fixtureId` when a match may be played for it (spec 4b §5.2): it is among the projection's `pending`
 * fixtures, neither side is withdrawn and no linked match holds it (`occupies`: live, or ended with a result).
 * Else `FIXTURE_NOT_READY` with its projected status (`unknown` when the draw has no such fixture) — `ready` when
 * it is pending but a side withdrew while a live match held it (the derivation leaves such a fixture alone, §5.4) —
 * or `FIXTURE_HAS_MATCH` with the match that holds it.
 */
export function requirePending(
  read: TournamentRead,
  projection: TournamentProjection,
  fixtureId: string,
): Result<PendingFixture, AppCoreError> {
  const fixture = projection.stages.flatMap((s) => s.fixtures).find((f) => f.id === fixtureId);
  if (fixture === undefined)
    return err(appError('FIXTURE_NOT_READY', { fixtureId, status: 'unknown' }));
  const pending = projection.stages.some((s) => s.pending.some((f) => f.id === fixtureId));
  const { a, b } = fixture;
  // A pending fixture has both sides (the format's contract); the null checks only narrow the type.
  if (!pending || a === null || b === null) {
    return err(appError('FIXTURE_NOT_READY', { fixtureId, status: fixture.status }));
  }
  const sides: readonly string[] = [a, b];
  const withdrawn = read.entries.some((e) => e.withdrawnAt !== null && sides.includes(e.playerId));
  if (withdrawn) return err(appError('FIXTURE_NOT_READY', { fixtureId, status: fixture.status }));
  const holder = read.matches.find((m) => m.tournament?.fixtureId === fixtureId && occupies(m));
  if (holder !== undefined) {
    return err(appError('FIXTURE_HAS_MATCH', { fixtureId, matchId: holder.id }));
  }
  return ok({ ...fixture, a, b });
}
