import type { MatchOutcome } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { simulateCorrection, type FixtureId } from '@edgepong/domain/tournament';
import { correctedEnd, occupies, type MatchRecord } from '../matches/index.js';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import { StorageError, type StorageFailureReason } from '../shared/storage-error.js';
import { projectionCorrupted, projectionInput } from './project.js';
import type { TournamentRead } from './tournament-reader.js';

/** A fixture the correction voids and the match that holds it. */
export interface VoidedFixture {
  readonly fixtureId: string;
  readonly match: MatchRecord;
}

/** What a correction of one fixture does to the rest of the bracket (spec 4b §5.3 step 2). */
export interface CorrectionVoids {
  /** The matches the correction voids with their fixtures, by fixture id. */
  readonly voided: readonly VoidedFixture[];
  /** How many started fixtures the draw does not know (the domain's `ignoredStarted`). */
  readonly ignoredStarted: number;
}

/**
 * The domain's `simulateCorrection` over the read path's input (spec 4b §5.3 step 2): `started` = the fixtures a
 * linked match holds (`occupies`: live, or ended with a result), the corrected one excluded; each fixture it voids
 * is named by the match that holds it. The caller has checked that `fixtureId` has a result. A domain error, or a
 * voided fixture no match holds, cannot come from stored data the commands wrote: `STORAGE_CORRUPTED`. The
 * corrected result is timed as the read path will see it: `correctedEnd(corrected)`, the end a correction keeps.
 */
export function correctionVoids(
  read: TournamentRead,
  fixtureId: string,
  outcome: MatchOutcome,
  corrected: Pick<MatchRecord, 'endedAt' | 'updatedAt'>,
): CorrectionVoids {
  const holders = new Map<FixtureId, MatchRecord>();
  for (const m of read.matches) {
    if (m.tournament !== null && occupies(m)) holders.set(m.tournament.fixtureId, m);
  }
  const started = [...holders.keys()].filter((id) => id !== fixtureId);
  const simulated = simulateCorrection({
    ...projectionInput(read),
    correction: { fixtureId: fixtureId as FixtureId, outcome, at: correctedEnd(corrected) },
    started,
  });
  if (!simulated.ok) throw projectionCorrupted(read.tournament.id, simulated.error);
  const voided = simulated.value.voided.map((fixtureId) => {
    const match = holders.get(fixtureId);
    if (match === undefined) throw corrupted(read, 'invalid-record');
    return { fixtureId, match };
  });
  return { voided, ignoredStarted: simulated.value.ignoredStarted.length };
}

/**
 * Spec 4b §5.3 step 4: a correction that voids matches goes ahead only when `confirmVoided` names exactly their
 * fixtures (as a set: order and repeats do not matter). Else `CORRECTION_AFFECTS_BRACKET` with the list as it is
 * now, so a confirmation given against an older state never voids a match the organizer did not see. Nothing to
 * void needs no confirmation.
 */
export function requireConfirmedVoids(
  voided: readonly VoidedFixture[],
  confirmVoided: readonly string[] | undefined,
): Result<void, AppCoreError> {
  const listed = voided.map((v) => ({ fixtureId: v.fixtureId, matchId: v.match.id }));
  if (listed.length === 0) return ok(undefined);
  const confirmed = new Set(confirmVoided ?? []);
  const same = confirmed.size === listed.length && listed.every((v) => confirmed.has(v.fixtureId));
  return same ? ok(undefined) : err(appError('CORRECTION_AFFECTS_BRACKET', { voided: listed }));
}

const corrupted = (read: TournamentRead, reason: StorageFailureReason): StorageError =>
  new StorageError('STORAGE_CORRUPTED', { kind: 'tournament', id: read.tournament.id, reason });
