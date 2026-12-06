import {
  projectTournament,
  type EntryId,
  type FixtureId,
  type GivenResult,
  type ProjectionInput,
  type SeededEntry,
  type TournamentError,
  type TournamentErrorCode,
  type TournamentProjection,
} from '@edgepong/domain/tournament';
import { fixtureResult } from '../matches/index.js';
import type { RecordKind } from '../shared/records.js';
import { StorageError } from '../shared/storage-error.js';
import { inSeedOrder } from './entry-order.js';
import { toDomainPlan } from './plan-check.js';
import type { TournamentRead } from './tournament-reader.js';

/** A stored record the projection cannot use: its only own reason besides the domain's refusal. */
const corrupted = (kind: RecordKind, id: string, reason: 'invalid-record'): StorageError =>
  new StorageError('STORAGE_CORRUPTED', { kind, id, reason });

/** The domain's refusal of stored tournament data, kept as a `StorageError` cause: named after its code. */
class TournamentRefusal extends Error {
  override readonly name: TournamentError['code'];
  readonly details: TournamentError['details'];

  constructor(error: TournamentError) {
    super(error.code);
    this.name = error.code;
    this.details = error.details;
  }
}

/** The fixture and stage ids a domain error's details name, if any. */
const idsOf = (details: object): { fixtureId?: string; stageId?: string } => ({
  ...('fixtureId' in details && typeof details.fixtureId === 'string'
    ? { fixtureId: details.fixtureId }
    : {}),
  ...('stageId' in details && typeof details.stageId === 'string'
    ? { stageId: details.stageId }
    : {}),
});

/**
 * `STORAGE_CORRUPTED` for a tournament whose stored data the domain refuses (`error`): the domain code as `reason`,
 * its `fixtureId` / `stageId` when it names them (ids only, 07 §4), and the refusal itself as `cause`.
 */
export const projectionCorrupted = (tournamentId: string, error: TournamentError): StorageError =>
  new StorageError(
    'STORAGE_CORRUPTED',
    {
      kind: 'tournament',
      id: tournamentId,
      reason: error.code,
      ...idsOf(error.details),
    },
    { cause: new TournamentRefusal(error) },
  );

/** Why `projectFor` refused stored data: the domain's code, or a record it cannot use. */
export type ProjectionRefusal = TournamentErrorCode | 'invalid-record';

/**
 * The refusal `projectFor` threw as `thrown`, read from what it builds itself — the `TournamentRefusal` cause of
 * `projectionCorrupted`, or `corrupted`'s `invalid-record` — or undefined for any other throw (rethrow it).
 */
export function projectionRefusal(thrown: unknown): ProjectionRefusal | undefined {
  if (!(thrown instanceof StorageError) || thrown.code !== 'STORAGE_CORRUPTED') return undefined;
  if (thrown.cause instanceof TournamentRefusal) return thrown.cause.name;
  return thrown.details.reason === 'invalid-record' ? 'invalid-record' : undefined;
}

/** The domain projection of stored data; an error cannot come from the commands, so it is corruption. */
function project(read: TournamentRead, input: ProjectionInput): TournamentProjection {
  const projected = projectTournament(input);
  if (!projected.ok) throw projectionCorrupted(read.tournament.id, projected.error);
  return projected.value;
}

/** The drawn field: every entry has its seed once the tournament is drawn (`entryId` = the player id). */
function seededEntries(read: TournamentRead): readonly SeededEntry[] {
  return inSeedOrder(read.entries).map((e) => {
    if (e.seed === null) throw corrupted('tournamentEntry', e.id, 'invalid-record');
    return { entryId: e.playerId as string as EntryId, seed: e.seed };
  });
}

type Position = readonly [stage: number, round: number];

/** Where each fixture sits: its stage's place in the plan and its round, from the projection of the draw alone. */
const positions = (skeleton: TournamentProjection): ReadonlyMap<FixtureId, Position> =>
  new Map(
    skeleton.stages.flatMap((stage, k) => stage.fixtures.map((f) => [f.id, [k, f.round]] as const)),
  );

/**
 * Results in a deterministic order (spec 4b §4.2): stage order, then round, then fixture id — never storage or
 * finish-time order, so the projection does not depend on when results arrived. A fixture the draw does not know
 * goes last (the projection then rejects it as corrupt data).
 */
function inPlayOrder(
  results: readonly GivenResult[],
  skeleton: TournamentProjection,
): readonly GivenResult[] {
  const at = positions(skeleton);
  const key = (r: GivenResult): Position => at.get(r.fixtureId) ?? [Infinity, Infinity];
  return [...results].sort((x, y) => {
    const [xs, xr] = key(x);
    const [ys, yr] = key(y);
    if (xs !== ys) return xs < ys ? -1 : 1;
    if (xr !== yr) return xr < yr ? -1 : 1;
    return x.fixtureId < y.fixtureId ? -1 : x.fixtureId > y.fixtureId ? 1 : 0;
  });
}

/**
 * The domain input of a drawn tournament (spec 4b §4.2, §5.4): its plan, its entries by seed, the lot seed of
 * its draw, the results of its linked matches (`fixtureResult`) in play order — each `at` its match's `endedAt`,
 * when it reached its outcome (kept by corrections), which orders event disqualifications (TR-12) — its
 * withdrawn entries, and the fixtures a live match occupies. Stored data the domain refuses throws `STORAGE_CORRUPTED`.
 */
export function projectionInput(read: TournamentRead): ProjectionInput {
  const { tournament } = read;
  if (tournament.draw === null) throw corrupted('tournament', tournament.id, 'invalid-record');
  const draw = {
    plan: toDomainPlan(tournament.plan),
    entries: seededEntries(read),
    seed: tournament.draw.seed,
  };
  const results = read.matches.flatMap((m) => {
    const outcome = fixtureResult(m);
    if (outcome === null || m.tournament === null) return [];
    // The record schema ties `endedAt` to the outcome; null here is corrupt data.
    if (m.endedAt === null) throw corrupted('match', m.id, 'invalid-record');
    return [{ fixtureId: m.tournament.fixtureId, outcome, at: m.endedAt }];
  });
  return {
    ...draw,
    results: inPlayOrder(results, project(read, { ...draw, results: [] })),
    withdrawn: read.entries.flatMap((e) =>
      e.withdrawnAt === null
        ? []
        : [{ entryId: e.playerId as string as EntryId, at: e.withdrawnAt }],
    ),
    occupied: read.matches.flatMap((m) =>
      m.status === 'live' && m.tournament !== null ? [m.tournament.fixtureId] : [],
    ),
  };
}

/**
 * The projection of a tournament (spec 4b §4.2): null for a draft (nothing is drawn yet), else the domain's
 * projection of `projectionInput`. A domain error on stored data is `STORAGE_CORRUPTED` naming the tournament,
 * the domain code and its ids (`projectionCorrupted`), never a partial view.
 */
export function projectFor(read: TournamentRead): TournamentProjection | null {
  return read.tournament.status === 'draft' ? null : project(read, projectionInput(read));
}
