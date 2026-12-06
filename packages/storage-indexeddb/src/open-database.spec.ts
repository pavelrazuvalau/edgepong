import { ChangeSet, StorageError, type RecordDraft } from '@edgepong/app-core';
import { describe, expect, it } from 'vitest';
import { openIndexedDbStore } from './index.js';
import { DB_VERSION, MIGRATIONS, type Migration } from './migrations.js';
import { openDatabase } from './open-database.js';

// Deterministic database names (06 §5: no randomness).
let named = 0;
const nextName = () => `open-database-${++named}`;

const failureOf = (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (e: unknown) => e,
  );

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

/** After a failed upgrade: still at `DB_VERSION`, with `ann` as she was. */
async function expectUnchanged(name: string): Promise<void> {
  const store = await openIndexedDbStore({ name });
  expect(await store.read((tx) => tx.all('player'))).toEqual([{ ...ann, version: 1 }]);
  store.close();
}

describe('the migration runner: failures after a migration returned', () => {
  it('reports a throw in a guarded request callback as migration-failed with its cause', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const next: Migration = (_db, tx, { guard }) => {
      const walk = tx.objectStore('player').openCursor();
      walk.onsuccess = guard(() => {
        const cursor = walk.result;
        if (cursor === null) return;
        // A function cannot be stored: `update` throws DataCloneError inside the callback.
        cursor.update({ ...(cursor.value as object), notStorable: () => 1 });
        cursor.continue();
      });
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, next]));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'migration-failed', version: DB_VERSION + 1 },
      cause: { name: 'DataCloneError' },
    });
    await expectUnchanged(name);
  });

  it('reports a request that fails after the migrations returned as migration-failed with its error', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const next: Migration = (_db, tx) => {
      tx.objectStore('player').add({ ...ann, version: 1 }); // the id is taken: ConstraintError, later
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, next]));
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'migration-failed', version: DB_VERSION + 1 },
      cause: { name: 'ConstraintError' },
    });
    await expectUnchanged(name);
  });

  it('keeps the first failure when a guarded callback fails after another one did', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const first = new Error('first');
    const next: Migration = (_db, tx, { guard }) => {
      const read = tx.objectStore('player').get(ann.id);
      read.onsuccess = guard(() => {
        guard(() => {
          throw first;
        })();
        throw new Error('second');
      });
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, next]));
    expect(failure).toMatchObject({
      details: { reason: 'migration-failed', version: DB_VERSION + 1 },
      cause: first,
    });
    await expectUnchanged(name);
  });

  it('reports an abort without an error with a synthesized AbortError as cause', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const next: Migration = (_db, tx) => {
      const read = tx.objectStore('player').get(ann.id);
      read.onsuccess = () => tx.abort(); // an abort no one reported: tx.error stays null
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, next]));
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'migration-failed', version: DB_VERSION + 1 },
    });
    const cause = (failure as StorageError).cause;
    expect(cause).toBeInstanceOf(DOMException);
    expect(cause).toMatchObject({ name: 'AbortError' });
    await expectUnchanged(name);
  });

  it('ignores a request error the migration handled and reports the real failure', async () => {
    const name = nextName();
    await latestWithAnn(name);
    const real = new Error('real');
    const next: Migration = (_db, tx, { guard }) => {
      const taken = tx.objectStore('player').add({ ...ann, version: 1 });
      taken.onerror = (event) => {
        event.preventDefault(); // handled: the upgrade goes on
        // fake-indexeddb 6.2.8 keeps a private `canceled` flag and never sets `defaultPrevented`; a browser does.
        Object.defineProperty(event, 'defaultPrevented', { value: true });
      };
      const read = tx.objectStore('player').get(ann.id);
      read.onsuccess = guard(() => {
        throw real;
      });
    };
    const failure = await failureOf(openDatabase(indexedDB, name, [...MIGRATIONS, next]));
    expect(failure).toMatchObject({
      details: { reason: 'migration-failed', version: DB_VERSION + 1 },
      cause: real,
    });
    await expectUnchanged(name);
  });
});
