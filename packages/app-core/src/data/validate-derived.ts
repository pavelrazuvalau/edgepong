import type { TournamentProjection } from '@edgepong/domain/tournament';
import { checkStoredFold, occupies, type MatchLink, type MatchRecord } from '../matches/index.js';
import type { AppCoreError } from '../shared/app-core-error.js';
import { StorageError } from '../shared/storage-error.js';
import { projectFor, type TournamentRead, type TournamentRecord } from '../tournaments/index.js';
import type { ValidatedSnapshot } from './exported-kinds.js';
import { importInvalid } from './import-invalid.js';

type Indexed<T> = { readonly row: T; readonly i: number };

/** A kept (not deleted) linked match with its index in the file and its link. */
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
      return importInvalid('derived', 'matchEvent', gap.row.id, `records.matchEvent.${gap.i}.seq`);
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
    if (!checked.folds || !checked.same) {
      return importInvalid('derived', 'match', m.id, `records.match.${i}`);
    }
  }
  return null;
}

/** The projection of a stored tournament, or null when the read path refuses it as corrupt data. */
function projectionOf(read: TournamentRead): TournamentProjection | null {
  try {
    return projectFor(read);
  } catch (thrown) {
    if (thrown instanceof StorageError && thrown.code === 'STORAGE_CORRUPTED') return null;
    throw thrown;
  }
}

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
    if (projection === null)
      return importInvalid('derived', 'tournament', row.id, `records.tournament.${i}`);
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

/** Every kept linked match points at a fixture of its tournament (a draft has none); one active match a fixture. */
function checkLinks(
  linked: readonly Linked[],
  fixtures: ReadonlyMap<string, ReadonlySet<string>>,
): AppCoreError | null {
  const active = new Set<string>();
  for (const { row, i, link } of linked) {
    const at = `records.match.${i}.tournament.fixtureId`;
    if (fixtures.get(link.tournamentId)?.has(link.fixtureId) !== true) {
      return importInvalid('derived', 'match', row.id, at);
    }
    const key = `${link.tournamentId}|${link.fixtureId}`;
    if (occupies(row)) {
      if (active.has(key)) return importInvalid('derived', 'match', row.id, at);
      active.add(key);
    }
  }
  return null;
}

/**
 * The tournaments against their matches: each drawn tournament's draw projects; every kept linked match points
 * at a fixture of it, at most one active match (live, or with a result) per fixture; then each projects with its
 * results.
 */
function checkTournaments(s: ValidatedSnapshot): AppCoreError | null {
  const linked = s.match.flatMap((row, i): Linked[] =>
    row.tournament !== null && row.deletedAt === null ? [{ row, i, link: row.tournament }] : [],
  );
  const fixtures = fixturesOf(s);
  if (!(fixtures instanceof Map)) return fixtures;
  const problem = checkLinks(linked, fixtures);
  if (problem !== null) return problem;
  const broken = drawn(s).find(({ row }) => projectionOf(readOf(s, row, linked)) === null);
  return broken === undefined
    ? null
    : importInvalid('derived', 'tournament', broken.row.id, `records.tournament.${broken.i}`);
}

/**
 * Step 5 of the import validation (spec 4b §6.3): the derived data the file carries is consistent with its level
 * 0 — gapless event logs, live-mode folds, tournament projections and their fixture links.
 */
export function checkDerived(snapshot: ValidatedSnapshot): AppCoreError | null {
  return checkLogs(snapshot) ?? checkFolds(snapshot) ?? checkTournaments(snapshot);
}
