import type { TournamentProjection } from '@edgepong/domain/tournament';
import { checkStoredFold, occupies, type MatchLink, type MatchRecord } from '../matches/index.js';
import type { AppCoreError, ImportDerivedReason } from '../shared/app-core-error.js';
import { StorageError } from '../shared/storage-error.js';
import { projectFor, type TournamentRead, type TournamentRecord } from '../tournaments/index.js';
import type { ValidatedSnapshot } from './exported-kinds.js';
import { derivedInvalid } from './import-invalid.js';

type Indexed<T> = { readonly row: T; readonly i: number };

/** A linked match with its index in the file and its link. */
type Linked = Indexed<MatchRecord> & { readonly link: MatchLink };

const byId = (x: { readonly id: string }, y: { readonly id: string }): number =>
  x.id < y.id ? -1 : x.id > y.id ? 1 : 0;

/** `rows` with their index in the file, grouped by `key`, each group in file order. */
function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, Indexed<T>[]> {
  const groups = new Map<string, Indexed<T>[]>();
  for (const [i, row] of rows.entries()) {
    const group = groups.get(key(row)) ?? [];
    group.push({ row, i });
    groups.set(key(row), group);
  }
  return groups;
}

/** Each match's event log is gapless from 1 (seqs are unique by step 3): the first event out of place. */
function checkLogs(s: ValidatedSnapshot): AppCoreError | null {
  for (const log of groupBy(s.matchEvent, (e) => e.matchId).values()) {
    const sorted = [...log].sort((x, y) => x.row.seq - y.row.seq);
    const gap = sorted.find(({ row }, n) => row.seq !== n + 1);
    if (gap !== undefined) {
      const at = `records.matchEvent.${gap.i}.seq`;
      return derivedInvalid('log-gap', 'matchEvent', gap.row.id, at);
    }
  }
  return null;
}

/** Each live-mode match's stored status and outcome (level 1) are the fold of its log (`checkStoredFold`). */
function checkFolds(s: ValidatedSnapshot): AppCoreError | null {
  const logs = groupBy(s.matchEvent, (e) => e.matchId);
  for (const [i, m] of s.match.entries()) {
    if (m.mode !== 'live') continue;
    const log = [...(logs.get(m.id) ?? [])].sort((x, y) => x.row.seq - y.row.seq);
    const checked = checkStoredFold(
      m,
      log.map(({ row }) => row.event),
    );
    const reason = !checked.folds ? checked.reason : checked.same ? null : 'fold-mismatch';
    if (reason !== null) return derivedInvalid(reason, 'match', m.id, `records.match.${i}`);
  }
  return null;
}

/**
 * Each tournament's entry seeds: none in a draft, exactly 1..n after the draw (ITTF audit O1 — a groups-first plan
 * would still project with a duplicate or a gap, and its placements would change). The first entry, in file order,
 * with a seed it may not have: any in a draft; else none, one outside 1..n, or one an earlier entry has.
 */
function checkSeeds(s: ValidatedSnapshot): AppCoreError | null {
  const status = new Map<string, string>(s.tournament.map((t) => [t.id, t.status]));
  for (const [tournamentId, entries] of groupBy(s.tournamentEntry, (e) => e.tournamentId)) {
    const draft = status.get(tournamentId) === 'draft';
    const taken = new Set<number>();
    for (const { row, i } of entries) {
      const { seed } = row;
      const fits = draft
        ? seed === null
        : seed !== null && seed <= entries.length && !taken.has(seed);
      if (!fits) {
        return derivedInvalid(
          'seed-invalid',
          'tournamentEntry',
          row.id,
          `records.tournamentEntry.${i}.seed`,
        );
      }
      if (seed !== null) taken.add(seed);
    }
  }
  return null;
}

/** Why the read path refused a stored tournament as corrupt data. */
interface Refused {
  readonly refused: ImportDerivedReason;
}

/**
 * The projection of a stored tournament, or why the read path refuses it as corrupt data: `projectFor` throws
 * `STORAGE_CORRUPTED` with the domain's `TournamentErrorCode` (`projectionCorrupted`) or `invalid-record` for a
 * record it cannot use, so its reason is one of `ImportDerivedReason`.
 */
function projectionOf(read: TournamentRead): TournamentProjection | Refused {
  try {
    const projected = projectFor(read);
    // Only drawn (or cancelled) tournaments are projected here (`drawn`): a draft has no projection.
    if (projected === null) throw new Error('projectionOf: a draft tournament has no projection');
    return projected;
  } catch (thrown) {
    if (thrown instanceof StorageError && thrown.code === 'STORAGE_CORRUPTED') {
      return { refused: (thrown.details.reason ?? 'invalid-record') as ImportDerivedReason };
    }
    throw thrown;
  }
}

const isRefused = (p: TournamentProjection | Refused): p is Refused => 'refused' in p;

/** The drawn (or cancelled) tournaments of the file, each with its index in the file. */
const drawn = (s: ValidatedSnapshot): readonly Indexed<TournamentRecord>[] =>
  s.tournament.flatMap((row, i) => (row.status === 'draft' ? [] : [{ row, i }]));

/**
 * The fixture ids of each drawn tournament — from the projection of its draw alone, which every fixture id of a
 * full projection is — or the first tournament whose draw does not project.
 */
function fixturesOf(s: ValidatedSnapshot): Map<string, ReadonlySet<string>> | AppCoreError {
  const fixtures = new Map<string, ReadonlySet<string>>();
  for (const { row, i } of drawn(s)) {
    const projection = projectionOf(readOf(s, row, []));
    if (isRefused(projection)) {
      const at = `records.tournament.${i}`;
      return derivedInvalid(projection.refused, 'tournament', row.id, at);
    }
    const ids = projection.stages.flatMap((stage) => stage.fixtures.map((f) => f.id as string));
    fixtures.set(row.id, new Set(ids));
  }
  return fixtures;
}

/** What the read path reads of `tournament` (`readAround`), taken from the file instead of a store. */
function readOf(
  s: ValidatedSnapshot,
  tournament: TournamentRecord,
  linked: readonly Linked[],
): TournamentRead {
  // As `tournamentMatchPort.linked` orders them: by fixture id, then match id.
  const inFixtureOrder = (x: Linked, y: Linked): number =>
    x.link.fixtureId < y.link.fixtureId
      ? -1
      : x.link.fixtureId > y.link.fixtureId
        ? 1
        : byId(x.row, y.row);
  return {
    tournament,
    entries: s.tournamentEntry.filter((e) => e.tournamentId === tournament.id).sort(byId),
    matches: linked
      .filter(({ link }) => link.tournamentId === tournament.id)
      .sort(inFixtureOrder)
      .map(({ row }) => row),
    history: 0,
  };
}

/**
 * Every linked match — a deleted one too: the link stays in the file and in the store — points at a fixture of
 * its tournament (a draft has none); one active kept match a fixture.
 */
function checkLinks(
  linked: readonly Linked[],
  fixtures: ReadonlyMap<string, ReadonlySet<string>>,
): AppCoreError | null {
  const active = new Set<string>();
  for (const { row, i, link } of linked) {
    const at = `records.match.${i}.tournament.fixtureId`;
    if (fixtures.get(link.tournamentId)?.has(link.fixtureId) !== true) {
      return derivedInvalid('fixture-unknown', 'match', row.id, at);
    }
    const key = `${link.tournamentId}|${link.fixtureId}`;
    if (row.deletedAt === null && occupies(row)) {
      if (active.has(key)) return derivedInvalid('fixture-occupied', 'match', row.id, at);
      active.add(key);
    }
  }
  return null;
}

/**
 * Every kept linked match that occupies its fixture (live, or with a result) is played by the fixture's sides, in
 * order (`fixtureToPlay` takes them from the fixture; the outcome's winner is a side). A voided match, or one
 * abandoned without a result, may stay on a fixture whose sides a confirmed correction changed.
 */
function checkSides(
  projection: TournamentProjection,
  linked: readonly Linked[],
): AppCoreError | null {
  const fixtures = new Map(
    projection.stages.flatMap((stage) => stage.fixtures.map((f) => [f.id as string, f])),
  );
  for (const { row, i, link } of linked) {
    if (!occupies(row)) continue;
    // Entry ids are player ids (spec 4b §11.1).
    const fixture = fixtures.get(link.fixtureId);
    const [a, b]: readonly (string | null | undefined)[] = [fixture?.a, fixture?.b];
    if (a !== row.a || b !== row.b) {
      const at = `records.match.${i}.tournament.fixtureId`;
      return derivedInvalid('wrong-sides', 'match', row.id, at);
    }
  }
  return null;
}

/**
 * The tournaments against their matches: each drawn tournament's draw projects; every linked match, deleted
 * ones included, points at a fixture of it, at most one active kept match (live, or with a result) per fixture;
 * then each projects with its kept results, and each active match is played by its fixture's sides.
 */
function checkTournaments(s: ValidatedSnapshot): AppCoreError | null {
  const everLinked = s.match.flatMap((row, i): Linked[] =>
    row.tournament !== null ? [{ row, i, link: row.tournament }] : [],
  );
  const linked = everLinked.filter(({ row }) => row.deletedAt === null);
  const fixtures = fixturesOf(s);
  if (!(fixtures instanceof Map)) return fixtures;
  const problem = checkLinks(everLinked, fixtures);
  if (problem !== null) return problem;
  for (const { row, i } of drawn(s)) {
    const projection = projectionOf(readOf(s, row, linked));
    if (isRefused(projection)) {
      const at = `records.tournament.${i}`;
      return derivedInvalid(projection.refused, 'tournament', row.id, at);
    }
    const ofTournament = linked.filter(({ link }) => link.tournamentId === row.id);
    const wrongSides = checkSides(projection, ofTournament);
    if (wrongSides !== null) return wrongSides;
  }
  return null;
}

/**
 * Step 5 of the import validation (spec 4b §6.3): the derived data the file carries is consistent with its level
 * 0 — gapless event logs, live-mode folds, entry seeds, tournament projections and their fixture links.
 */
export function checkDerived(snapshot: ValidatedSnapshot): AppCoreError | null {
  return (
    checkLogs(snapshot) ??
    checkFolds(snapshot) ??
    checkSeeds(snapshot) ??
    checkTournaments(snapshot)
  );
}
