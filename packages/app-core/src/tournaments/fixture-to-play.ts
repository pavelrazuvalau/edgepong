import type { MatchRules } from '@edgepong/contracts';
import { ok, type PlayerId, type Result } from '@edgepong/domain';
import { validatePlan } from '@edgepong/domain/tournament';
import type { MatchLink } from '../matches/index.js';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { ReadTx } from '../shared/store.js';
import { StorageError } from '../shared/storage-error.js';
import { toDomainPlan } from './plan-check.js';
import { projectFor } from './project.js';
import { requireDrawn } from './require-drawn.js';
import { requirePending } from './require-pending.js';
import type { TournamentRead } from './tournament-reader.js';

/** What a new match for a pending fixture is played between and under (spec 4b §5.2). */
export interface FixtureToPlay {
  readonly read: TournamentRead;
  readonly a: PlayerId;
  readonly b: PlayerId;
  readonly rules: MatchRules;
  readonly link: MatchLink;
}

/**
 * Reads the drawn tournament and judges that its fixture may get a match (`requireDrawn`, `requirePending` on its
 * projection): the players are the fixture's sides (`entryId` = player id), the rules its stage's
 * (`format.matchRules(config)` — never read from the config here, spec 4b §8). A stored plan the domain refuses is
 * `STORAGE_CORRUPTED` (it was judged when stored).
 */
export async function fixtureToPlay(
  tx: ReadTx,
  tournamentId: string,
  fixtureId: string,
): Promise<Result<FixtureToPlay, AppCoreError>> {
  const found = await requireDrawn(tx, tournamentId);
  if (!found.ok) return found;
  const read = found.value;
  // A drawn tournament always projects (`projectFor` is null only for a draft).
  const projection = projectFor(read);
  if (projection === null) throw corrupted(read);
  const pending = requirePending(read, projection, fixtureId);
  if (!pending.ok) return pending;
  const fixture = pending.value;
  return ok({
    read,
    a: fixture.a as string as PlayerId,
    b: fixture.b as string as PlayerId,
    rules: stageRules(read, fixture.stageId),
    link: { tournamentId: read.tournament.id, fixtureId: fixture.id },
  });
}

/** The match rules of a stage, as its format gives them for its config. */
function stageRules(read: TournamentRead, stageId: string): MatchRules {
  const stages = validatePlan(toDomainPlan(read.tournament.plan));
  const stage = stages.ok ? stages.value.find((s) => s.stageId === stageId) : undefined;
  if (stage === undefined) throw corrupted(read);
  return stage.format.matchRules(stage.config);
}

const corrupted = (read: TournamentRead): StorageError =>
  new StorageError('STORAGE_CORRUPTED', {
    kind: 'tournament',
    id: read.tournament.id,
    reason: 'invalid-record',
  });
