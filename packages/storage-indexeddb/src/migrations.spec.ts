import {
  ChangeSet,
  indexesOf,
  RECORD_KINDS,
  StorageError,
  type RecordDraft,
} from '@edgepong/app-core';
import { describe, expect, it, vi } from 'vitest';
import { openIndexedDbStore } from './index.js';
import { DB_VERSION, MIGRATIONS, type Migration } from './migrations.js';
import { openDatabase } from './open-database.js';

/** Opens `name` at `version` with the raw API; `upgrade` runs in `onupgradeneeded`. */
function rawOpen(
  name: string,
  version: number,
  upgrade: (db: IDBDatabase) => void = () => undefined,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => upgrade(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('open failed'));
  });
}

/** The stores of `db` with their key paths and indexes, as plain data. */
function layoutOf(db: IDBDatabase) {
  const names = [...db.objectStoreNames];
  if (names.length === 0) return {};
  const tx = db.transaction(names, 'readonly');
  return Object.fromEntries(
    names.map((name) => {
      const store = tx.objectStore(name);
      const indexes = [...store.indexNames].map((i): [string, unknown] => {
        const index = store.index(i);
        return [i, { keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry }];
      });
      return [name, { keyPath: store.keyPath, indexes: Object.fromEntries(indexes) }];
    }),
  );
}

/** The layout every record kind and `INDEXES` call for. */
function expectedLayout() {
  return Object.fromEntries(
    RECORD_KINDS.map((kind) => {
      const indexes = indexesOf(kind).map(([name, def]): [string, unknown] => [
        name,
        {
          keyPath: typeof def.keyPath === 'string' ? def.keyPath : [...def.keyPath],
          unique: def.unique === true,
          multiEntry: def.multiEntry === true,
        },
      ]);
      return [kind, { keyPath: 'id', indexes: Object.fromEntries(indexes) }];
    }),
  );
}

// Deterministic database names (06 §5: no randomness).
let named = 0;
const nextName = () => `migrations-${++named}`;

const failureOf = (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (e: unknown) => e,
  );

describe('migrations', () => {
  it('has one migration per version', () => {
    expect(DB_VERSION).toBe(2);
    expect(MIGRATIONS).toHaveLength(DB_VERSION);
  });

  it('upgrades a new database (version 0, no stores) to the latest version with every store and index', async () => {
    const name = nextName();
    const store = await openIndexedDbStore({ name });
    store.close();
    const db = await rawOpen(name, DB_VERSION);
    expect(db.version).toBe(DB_VERSION);
    expect(layoutOf(db)).toEqual(expectedLayout());
    db.close();
  });
});

describe('the migration runner', () => {
  it('applies the migrations above the stored version, in order, each once', async () => {
    const name = nextName();
    const ran: string[] = [];
    const step =
      (label: string, store: string): Migration =>
      (db, tx) => {
        expect(tx.mode).toBe('versionchange');
        ran.push(label);
        db.createObjectStore(store, { keyPath: 'id' });
      };
    const [one, two] = [step('v1', 'a'), step('v2', 'b')];
    (await openDatabase(indexedDB, name, [one])).close();
    const db = await openDatabase(indexedDB, name, [one, two]);
    expect(ran).toEqual(['v1', 'v2']);
    expect([db.version, [...db.objectStoreNames]]).toEqual([2, ['a', 'b']]);
    db.close();
  });

  it('fails the open with the cause when a migration throws, leaving the old version', async () => {
    const name = nextName();
    const broken = new Error('migration bug');
    const bad: Migration = () => {
      throw broken;
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [bad]));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'migration-failed', version: 1 },
      cause: broken,
    });
    const db = await openDatabase(indexedDB, name, MIGRATIONS);
    expect(layoutOf(db)).toEqual(expectedLayout());
    db.close();
  });
});

describe('migrations over existing data', () => {
  const ann: RecordDraft<'player'> = {
    id: '00000000-0001-7000-8000-000000000001' as RecordDraft<'player'>['id'],
    createdAt: 1,
    updatedAt: 1,
    displayName: 'Ann',
    color: '#1e88e5',
    initials: 'A',
    accountId: null,
  };

  /** A database at `DB_VERSION` holding `ann`. */
  async function latestWithAnn(name: string): Promise<void> {
    const store = await openIndexedDbStore({ name });
    expect(await store.commit(ChangeSet.empty.put('player', ann, null))).toEqual({
      ok: true,
      value: undefined,
    });
    store.close();
  }

  it('a later migration that throws reports its version and leaves the data and the version', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const broken = new Error('next bug');
    const next: Migration = (_db, tx) => {
      tx.objectStore('player').createIndex('byName', 'displayName');
      throw broken;
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, next]));
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'migration-failed', version: DB_VERSION + 1 },
      cause: broken,
    });
    const db = await rawOpen(name, DB_VERSION);
    expect(db.version).toBe(DB_VERSION);
    expect(layoutOf(db)).toEqual(expectedLayout());
    db.close();
    const store = await openIndexedDbStore({ name });
    expect(await store.read((tx) => tx.all('player'))).toEqual([{ ...ann, version: 1 }]);
    store.close();
  });

  it('a failing migration from version 0 rolls back every one before it as well', async () => {
    const name = nextName();
    const extra: Migration = (db) => {
      db.createObjectStore('extra', { keyPath: 'id' });
    };
    const bad: Migration = () => {
      throw new Error('last bug');
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, extra, bad]));
    expect(failure).toMatchObject({
      details: { reason: 'migration-failed', version: DB_VERSION + 2 },
    });
    let upgradedFromZero = false;
    const db = await rawOpen(name, 1, () => {
      upgradedFromZero = true;
    });
    expect(upgradedFromZero).toBe(true);
    expect([...db.objectStoreNames]).toEqual([]);
    db.close();
  });

  it('a migration that adds an index over stored data indexes the existing records', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const next: Migration = (_db, tx) => {
      tx.objectStore('player').createIndex('byName', 'displayName');
    };
    const db = await openDatabase(indexedDB, name, [...MIGRATIONS, next]);
    const found = await new Promise<unknown[]>((resolve, reject) => {
      const req = db
        .transaction('player', 'readonly')
        .objectStore('player')
        .index('byName')
        .getAll('Ann');
      req.onsuccess = () => resolve(req.result as unknown[]);
      req.onerror = () => reject(req.error ?? new Error('lookup failed'));
    });
    expect(found).toEqual([{ ...ann, version: 1 }]);
    db.close();
  });
});

describe('opening the store', () => {
  it('reopens the database with its data', async () => {
    const name = nextName();
    const first = await openIndexedDbStore({ name });
    const ann: RecordDraft<'player'> = {
      id: '00000000-0001-7000-8000-000000000000' as RecordDraft<'player'>['id'],
      createdAt: 1,
      updatedAt: 1,
      displayName: 'Ann',
      color: '#1e88e5',
      initials: 'AN',
      accountId: null,
    };
    expect(await first.commit(ChangeSet.empty.put('player', ann, null))).toEqual({
      ok: true,
      value: undefined,
    });
    first.close();
    const again = await openIndexedDbStore({ name });
    expect(await again.read((tx) => tx.all('player'))).toEqual([{ ...ann, version: 1 }]);
    again.close();
  });

  it('opens through the factory it is given', async () => {
    const name = nextName();
    const open = vi.spyOn(indexedDB, 'open');
    const store = await openIndexedDbStore({ name, factory: indexedDB });
    expect(open).toHaveBeenCalledWith(name, DB_VERSION);
    store.close();
  });

  it('reports a factory that refuses to open, with the cause', async () => {
    const refused = new TypeError('no databases here');
    const factory = {
      open: () => {
        throw refused;
      },
    } as unknown as IDBFactory;
    const failure = await failureOf(openIndexedDbStore({ factory }));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'open-failed' },
      cause: refused,
    });
  });

  it('refuses a database newer than the code', async () => {
    const name = nextName();
    (await rawOpen(name, DB_VERSION + 1)).close();
    const failure = await failureOf(openIndexedDbStore({ name }));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_VERSION_UNSUPPORTED',
      details: { supported: DB_VERSION },
    });
    expect((failure as StorageError).cause).toBeInstanceOf(DOMException);
  });

  it('reports an upgrade blocked by another connection, and closes the late connection', async () => {
    const name = nextName();
    const holder = await rawOpen(name, DB_VERSION); // another tab: no versionchange handler
    const upgrade = [...MIGRATIONS, () => undefined];
    const failure = await failureOf(openDatabase(indexedDB, name, upgrade));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({ code: 'STORAGE_UNAVAILABLE', details: { reason: 'blocked' } });
    holder.close();
    // The blocked open completes once the holder is gone; the store closes it at once, so the next
    // upgrade is not blocked by it.
    const next = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, DB_VERSION + 2);
      req.onblocked = () => reject(new Error('blocked by a leaked connection'));
      req.onsuccess = () => resolve(req.result);
    });
    expect(next.version).toBe(DB_VERSION + 2);
    next.close();
  });

  it('closes its connection when another one upgrades the database', async () => {
    const name = nextName();
    const store = await openIndexedDbStore({ name });
    const newer = await rawOpen(name, DB_VERSION + 1);
    expect(newer.version).toBe(DB_VERSION + 1);
    newer.close();
    const failure = await failureOf(store.read((tx) => tx.all('player')));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'version-change' },
    });
  });
});
