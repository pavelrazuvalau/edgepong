/** What the runner gives a migration besides the database and its transaction. */
export interface MigrationContext {
  /**
   * Wraps a request callback of the migration (e.g. a cursor's `onsuccess`): a throw inside it aborts the upgrade
   * and fails the open with `migration-failed` for this migration's version and the thrown error as the cause
   * (unguarded, the browser would abort with a bare `AbortError`).
   */
  readonly guard: <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => void;
}

/**
 * One schema step, run inside the `versionchange` transaction `tx` of `onupgradeneeded` (spec 4a §5.5, LM-3).
 * `MIGRATIONS[n]` upgrades a database from version `n` to `n + 1`.
 */
export type Migration = (db: IDBDatabase, tx: IDBTransaction, ctx: MigrationContext) => void;

interface IndexSpec {
  readonly name: string;
  readonly keyPath: string | readonly string[];
  readonly unique?: boolean;
  readonly multiEntry?: boolean;
}

/**
 * The v1 layout, written out rather than derived from `INDEXES`: a shipped migration never changes. When
 * `INDEXES` or the record kinds change, add a migration; the migration tests compare the database the whole
 * list builds with `INDEXES` and fail until one is added.
 */
const V1_STORES: Readonly<Record<string, readonly IndexSpec[]>> = {
  player: [],
  localProfile: [],
  league: [],
  membership: [
    { name: 'byLeague', keyPath: 'leagueId' },
    { name: 'byPlayer', keyPath: 'playerId' },
    { name: 'byLeaguePlayer', keyPath: ['leagueId', 'playerId'], unique: true },
  ],
  match: [
    { name: 'byLeague', keyPath: ['leagueId', 'playedAt'] },
    { name: 'byPlayer', keyPath: 'players', multiEntry: true },
  ],
  matchEvent: [
    { name: 'byMatch', keyPath: ['matchId', 'seq'], unique: true },
    { name: 'byEventId', keyPath: 'eventId', unique: true },
  ],
  leagueHistory: [],
  ratingEntry: [
    { name: 'byLeague', keyPath: 'leagueId' },
    { name: 'byLeaguePlayer', keyPath: ['leagueId', 'playerId'] },
  ],
  ratingStanding: [{ name: 'byLeague', keyPath: 'leagueId' }],
  ratingState: [],
};

const v1: Migration = (db) => {
  for (const [name, indexes] of Object.entries(V1_STORES)) {
    const store = db.createObjectStore(name, { keyPath: 'id' });
    for (const { name: index, keyPath, unique = false, multiEntry = false } of indexes) {
      store.createIndex(index, typeof keyPath === 'string' ? keyPath : [...keyPath], {
        unique,
        multiEntry,
      });
    }
  }
};

/** The stores v2 adds (spec 4b §4.3, TR-1), written out like v1. */
const V2_STORES: Readonly<Record<string, readonly IndexSpec[]>> = {
  tournament: [{ name: 'byLeague', keyPath: 'leagueId' }],
  tournamentEntry: [
    { name: 'byTournament', keyPath: 'tournamentId' },
    { name: 'byTournamentPlayer', keyPath: ['tournamentId', 'playerId'], unique: true },
  ],
  tournamentHistory: [],
};

/** Creates `indexes` on `store`; v2's own copy, so a later migration's needs never change a shipped one. */
function createV2Indexes(store: IDBObjectStore, indexes: readonly IndexSpec[]): void {
  for (const { name, keyPath, unique = false, multiEntry = false } of indexes) {
    store.createIndex(name, typeof keyPath === 'string' ? keyPath : [...keyPath], {
      unique,
      multiEntry,
    });
  }
}

/**
 * v2: the tournament stores and `match.byTournament` (a match with `tournament: null` has no entry in it). Every
 * stored match gains `tournament: null` and `endedAt` — the strict v2 schema refuses a match without them — with
 * its `version` and `updatedAt` kept. `endedAt` is `updatedAt` for a match with an outcome (v1 kept no end time;
 * its last write is the end of play or a correction since), else null. The cursor runs in the `versionchange` transaction, so a
 * failed write aborts the whole upgrade (reported as `migration-failed` for version 2 with its cause).
 */
const v2: Migration = (db, tx, { guard }) => {
  for (const [name, indexes] of Object.entries(V2_STORES)) {
    createV2Indexes(db.createObjectStore(name, { keyPath: 'id' }), indexes);
  }
  const matches = tx.objectStore('match');
  createV2Indexes(matches, [
    { name: 'byTournament', keyPath: ['tournament.tournamentId', 'tournament.fixtureId'] },
  ]);
  const walk = matches.openCursor();
  walk.onsuccess = guard(() => {
    const cursor = walk.result;
    if (cursor === null) return;
    const match = cursor.value as { readonly outcome?: unknown; readonly updatedAt?: unknown };
    const endedAt = match.outcome === null || match.outcome === undefined ? null : match.updatedAt;
    cursor.update({ ...match, tournament: null, endedAt });
    cursor.continue();
  });
};

/** Every migration in order; the database version is their count. */
export const MIGRATIONS: readonly Migration[] = Object.freeze([v1, v2]);

export const DB_VERSION: number = MIGRATIONS.length;
