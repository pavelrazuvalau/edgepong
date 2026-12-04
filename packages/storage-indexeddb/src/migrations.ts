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

/** Every migration in order; the database version is their count. */
export const MIGRATIONS: readonly Migration[] = Object.freeze([v1]);

export const DB_VERSION: number = MIGRATIONS.length;
