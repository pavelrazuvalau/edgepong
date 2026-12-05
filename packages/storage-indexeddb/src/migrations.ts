/**
 * One schema step, run inside the `versionchange` transaction `tx` of `onupgradeneeded` (spec 4a §5.5, LM-3).
 * `MIGRATIONS[n]` upgrades a database from version `n` to `n + 1`.
 */
export type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;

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

function createIndexes(store: IDBObjectStore, indexes: readonly IndexSpec[]): void {
  for (const { name, keyPath, unique = false, multiEntry = false } of indexes) {
    store.createIndex(name, typeof keyPath === 'string' ? keyPath : [...keyPath], {
      unique,
      multiEntry,
    });
  }
}

function createStores(db: IDBDatabase, stores: Readonly<Record<string, readonly IndexSpec[]>>) {
  for (const [name, indexes] of Object.entries(stores)) {
    createIndexes(db.createObjectStore(name, { keyPath: 'id' }), indexes);
  }
}

const v1: Migration = (db) => createStores(db, V1_STORES);

/** The stores v2 adds (spec 4b §4.3, TR-1), written out like v1. */
const V2_STORES: Readonly<Record<string, readonly IndexSpec[]>> = {
  tournament: [{ name: 'byLeague', keyPath: 'leagueId' }],
  tournamentEntry: [
    { name: 'byTournament', keyPath: 'tournamentId' },
    { name: 'byTournamentPlayer', keyPath: ['tournamentId', 'playerId'], unique: true },
  ],
  tournamentHistory: [],
};

/**
 * v2: the tournament stores and `match.byTournament` (a match with `tournament: null` has no entry in it). Every
 * stored match gains `tournament: null` — the strict v2 schema refuses a match without it — with its `version`
 * and `updatedAt` kept: the data it holds is the same. The cursor runs in the `versionchange` transaction, so a
 * failed write aborts the whole upgrade.
 */
const v2: Migration = (db, tx) => {
  createStores(db, V2_STORES);
  const matches = tx.objectStore('match');
  createIndexes(matches, [
    { name: 'byTournament', keyPath: ['tournament.tournamentId', 'tournament.fixtureId'] },
  ]);
  const walk = matches.openCursor();
  walk.onsuccess = () => {
    const cursor = walk.result;
    if (cursor === null) return;
    cursor.update({ ...(cursor.value as object), tournament: null });
    cursor.continue();
  };
};

/** Every migration in order; the database version is their count. */
export const MIGRATIONS: readonly Migration[] = Object.freeze([v1, v2]);

export const DB_VERSION: number = MIGRATIONS.length;
