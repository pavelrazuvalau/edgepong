import { ChangeSet, StorageError, type RecordDraft } from '@edgepong/app-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeAbort } from './commit.js';
import { openIndexedDbStore, type IndexedDbStore } from './index.js';
import { request, transaction } from './request.js';

const id = (n: number) => `00000000-000${n}-7000-8000-000000000000`;

const player = (n: number, displayName: string): RecordDraft<'player'> => ({
  id: id(n) as RecordDraft<'player'>['id'],
  createdAt: 1,
  updatedAt: 1,
  displayName,
  color: '#1e88e5',
  initials: displayName.slice(0, 2),
  accountId: null,
});

const failureOf = (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (e: unknown) => e,
  );

/** Writes `value` into object store `kind` of database `name`, bypassing the store. */
function rawPut(name: string, kind: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error ?? new Error('open failed'));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(kind, 'readwrite');
      tx.objectStore(kind).put(value);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => reject(tx.error ?? new Error('aborted'));
    };
  });
}

/** Makes every `IDBObjectStore.add` run `then(request, store)` right after it places its request. */
function afterAdd(then: (req: IDBRequest<IDBValidKey>, store: IDBObjectStore) => void): void {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- re-applied below with the store as `this`
  const add = IDBObjectStore.prototype.add;
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore['add']>
  ) {
    const req = add.apply(this, args);
    then(req, this);
    return req;
  });
}

// Deterministic database names (06 §5: no randomness); every store is closed after its test.
let named = 0;
const nextName = () => `errors-${++named}`;
const opened: IndexedDbStore[] = [];
afterEach(() => {
  for (const store of opened.splice(0)) store.close();
});

async function newStore() {
  const name = nextName();
  const store = await openIndexedDbStore({ name });
  opened.push(store);
  return { name, store };
}

describe('reading stored records', () => {
  it('refuses a stored record that fails its schema, from get, all and byIndex', async () => {
    const { name, store } = await newStore();
    const bad = { ...player(1, 'Ann'), version: 1, displayName: ' padded ' };
    await rawPut(name, 'player', bad);
    const leagueId = id(2);
    const membership = { id: id(3), leagueId, playerId: id(1), version: 0 };
    await rawPut(name, 'membership', membership);
    const reads = [
      store.read((tx) => tx.get('player', bad.id)),
      store.read((tx) => tx.all('player')),
      store.read((tx) => tx.byIndex('membership', 'byLeague', leagueId)),
    ];
    const failures = await Promise.all(reads.map(failureOf));
    for (const failure of failures) expect(failure).toBeInstanceOf(StorageError);
    expect(failures).toMatchObject([
      { code: 'STORAGE_CORRUPTED', details: { kind: 'player', id: bad.id } },
      { code: 'STORAGE_CORRUPTED', details: { kind: 'player', id: bad.id } },
      { code: 'STORAGE_CORRUPTED', details: { kind: 'membership', id: membership.id } },
    ]);
    expect((failures[0] as StorageError).cause).toBeDefined();
  });

  it('runs two awaited reads in sequence, and parallel reads, in one transaction', async () => {
    const { store } = await newStore();
    const [ann, bob] = [player(1, 'Ann'), player(2, 'Bob')];
    const set = ChangeSet.empty.put('player', ann, null).put('player', bob, null);
    expect(await store.commit(set)).toEqual({ ok: true, value: undefined });
    const seen = await store.read(async (tx) => {
      const first = await tx.get('player', ann.id);
      const second = await tx.get('player', bob.id);
      const both = await Promise.all([tx.all('player'), tx.get('player', ann.id)]);
      return [first?.displayName, second?.displayName, both[0].length, both[1]?.displayName];
    });
    expect(seen).toEqual(['Ann', 'Bob', 2, 'Ann']);
  });

  it('fails a read that awaits something other than its ReadTx inside its transaction', async () => {
    const { store } = await newStore();
    let written: unknown;
    const failure = await failureOf(
      store.read(async (tx) => {
        await tx.all('player');
        // A readwrite transaction whose scope overlaps this readonly one's starts only after it has finished,
        // so awaiting the write outlives the transaction by ordering, not by a timer race.
        written = await store.commit(ChangeSet.empty.put('player', player(1, 'Ann'), null));
        return tx.all('player');
      }),
    );
    expect(written).toEqual({ ok: true, value: undefined });
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-inactive' },
    });
    expect((failure as StorageError).cause).toBeInstanceOf(DOMException);
  });

  it.each(['TransactionInactiveError', 'InvalidStateError'])(
    'maps a request refused with %s (the transaction has ended) to transaction-inactive',
    async (name) => {
      const refused = new DOMException('refused', name);
      const failure = await failureOf(
        request(() => {
          throw refused;
        }),
      );
      expect(failure).toBeInstanceOf(StorageError);
      expect(failure).toMatchObject({
        code: 'STORAGE_UNAVAILABLE',
        details: { reason: 'transaction-inactive' },
        cause: refused,
      });
    },
  );

  it.each([
    ['DataError', new DOMException('bad key', 'DataError')],
    ['a TypeError', new TypeError('bad argument')],
    ['a non-error', 'not an error'],
  ])(
    'passes a request refused with %s (a bug, not the backend) on unchanged',
    async (_n, refused) => {
      const failure = await failureOf(
        request(() => {
          throw refused; // eslint-disable-line @typescript-eslint/only-throw-error -- a non-Error is a case under test
        }),
      );
      expect(failure).toBe(refused);
    },
  );

  it('maps a request refused for a missing store or index to STORAGE_CORRUPTED schema-mismatch', async () => {
    const missing = new DOMException('no such store', 'NotFoundError');
    const failure = await failureOf(
      request(() => {
        throw missing;
      }),
    );
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { reason: 'schema-mismatch' },
      cause: missing,
    });
  });

  it('maps a request refused by the backend (QuotaExceededError) to request-failed', async () => {
    const full = new DOMException('full', 'QuotaExceededError');
    const failure = await failureOf(
      request(() => {
        throw full;
      }),
    );
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'request-failed' },
      cause: full,
    });
  });

  it('reports a transaction over a store the database lacks as STORAGE_CORRUPTED schema-mismatch', async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open(nextName(), 1);
      open.onsuccess = () => resolve(open.result);
    });
    const failure = (() => {
      try {
        return transaction(db, ['no-such-store'], 'readonly');
      } catch (e) {
        return e;
      }
    })();
    db.close();
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { reason: 'schema-mismatch' },
      cause: { name: 'NotFoundError' },
    });
  });

  it('passes a transaction refused for a bad argument (a bug) on unchanged', async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open(nextName(), 1);
      open.onsuccess = () => resolve(open.result);
    });
    const failure = (() => {
      try {
        return transaction(db, [], 'readonly');
      } catch (e) {
        return e;
      }
    })();
    db.close();
    expect(failure).not.toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({ name: 'InvalidAccessError' });
  });

  it('passes a lookup key IndexedDB refuses (DataError: a bug in the caller) on unchanged', async () => {
    const { store } = await newStore();
    const failure = await failureOf(
      store.read((tx) => tx.byIndex('match', 'byLeague', Number.NaN)),
    );
    expect(failure).not.toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({ name: 'DataError' });
  });

  it('reports a read of a store the database lacks as STORAGE_CORRUPTED schema-mismatch', async () => {
    const { store } = await newStore();
    const failure = await failureOf(store.read((tx) => tx.get('noSuchKind' as 'player', id(1))));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { reason: 'schema-mismatch' },
      cause: { name: 'NotFoundError' },
    });
  });

  it('names a corrupt record by its id only when the id is well-formed', async () => {
    const { name, store } = await newStore();
    const typed = { ...player(1, 'Ann'), version: 1, id: 'Ann typed this' };
    await rawPut(name, 'player', typed);
    const failure = await failureOf(store.read((tx) => tx.all('player')));
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: '<invalid>' },
    });
    const entry = { id: `${id(1)}:${id(2)}`, version: 1 };
    await rawPut(name, 'ratingEntry', entry);
    const profile = { id: 'local-profile', version: 0 };
    await rawPut(name, 'localProfile', profile);
    const failures = await Promise.all([
      failureOf(store.read((tx) => tx.all('ratingEntry'))),
      failureOf(store.read((tx) => tx.all('localProfile'))),
    ]);
    expect(failures).toMatchObject([
      { code: 'STORAGE_CORRUPTED', details: { kind: 'ratingEntry', id: entry.id } },
      { code: 'STORAGE_CORRUPTED', details: { kind: 'localProfile', id: 'local-profile' } },
    ]);
  });

  it('fails every call after close with reason closed', async () => {
    const { store } = await newStore();
    store.close();
    const failures = await Promise.all([
      failureOf(store.read((tx) => tx.all('player'))),
      failureOf(store.commit(ChangeSet.empty.put('player', player(1, 'Ann'), null))),
    ]);
    expect(failures).toMatchObject([
      { code: 'STORAGE_UNAVAILABLE', details: { reason: 'closed' } },
      { code: 'STORAGE_UNAVAILABLE', details: { reason: 'closed' } },
    ]);
    for (const failure of failures) expect((failure as StorageError).cause).toBeDefined();
  });

  it('reports a host without IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const failure = await failureOf(openIndexedDbStore({}));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'no-indexeddb' },
    });
  });
});

describe('committing', () => {
  it('refuses a record that fails its schema and writes nothing of the set', async () => {
    const { store } = await newStore();
    const [ann, bad] = [player(1, 'Ann'), player(2, ' padded ')];
    const set = ChangeSet.empty.put('player', ann, null).put('player', bad, null);
    const failure = await failureOf(store.commit(set));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: bad.id, reason: 'invalid-record' },
    });
    expect((failure as StorageError).cause).toBeDefined();
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('reports a transaction aborted by someone else during a request', async () => {
    const { store } = await newStore();
    afterAdd((_, objectStore) => objectStore.transaction.abort());
    const failure = await failureOf(
      store.commit(ChangeSet.empty.put('player', player(1, 'A'), null)),
    );
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-aborted' },
    });
    expect((failure as StorageError).cause).toMatchObject({ name: 'AbortError' });
    vi.restoreAllMocks();
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('reports a transaction aborted by someone else after its last request', async () => {
    const { store } = await newStore();
    afterAdd((req, objectStore) =>
      req.addEventListener('success', () => objectStore.transaction.abort()),
    );
    const failure = await failureOf(
      store.commit(ChangeSet.empty.put('player', player(1, 'A'), null)),
    );
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-aborted' },
    });
    expect((failure as StorageError).cause).toBeInstanceOf(DOMException);
    vi.restoreAllMocks();
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('reports transaction-finished when a request fails after the transaction committed by itself', async () => {
    const { store } = await newStore();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- re-applied below with the store as `this`
    const add = IDBObjectStore.prototype.add;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['add']>
    ) {
      this.transaction.commit();
      return add.apply(this, args);
    });
    const failure = await failureOf(
      store.commit(ChangeSet.empty.put('player', player(1, 'A'), null)),
    );
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-finished' },
      cause: { code: 'STORAGE_UNAVAILABLE', details: { reason: 'transaction-inactive' } },
    });
    vi.restoreAllMocks();
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('throws transaction-finished when a conflict is found after the transaction committed by itself', async () => {
    const { store } = await newStore();
    const ann = player(1, 'Ann');
    await store.commit(ChangeSet.empty.put('player', ann, null));
    // eslint-disable-next-line @typescript-eslint/unbound-method -- re-applied below with the store as `this`
    const get = IDBObjectStore.prototype.get;
    vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['get']>
    ) {
      const req = get.apply(this, args);
      this.transaction.commit();
      return req;
    });
    const failure = await failureOf(store.commit(ChangeSet.empty.put('player', ann, null)));
    vi.restoreAllMocks();
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-finished' },
    });
    expect((failure as StorageError).cause).toMatchObject({ name: 'InvalidStateError' });
  });
});

describe('safeAbort', () => {
  it('returns the InvalidStateError of a finished transaction and null after a real abort', () => {
    const finished = new DOMException('finished', 'InvalidStateError');
    expect(
      safeAbort({
        abort: () => {
          throw finished;
        },
      }),
    ).toBe(finished);
    expect(safeAbort({ abort: () => undefined })).toBeNull();
  });

  it('reports any other abort failure as STORAGE_UNAVAILABLE abort-failed with the abort error', () => {
    const other = new TypeError('boom');
    const failure = (() => {
      try {
        return safeAbort({
          abort: () => {
            throw other;
          },
        });
      } catch (e) {
        return e;
      }
    })();
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'abort-failed' },
      cause: other,
    });
  });

  it('keeps the failure that led to the abort next to the abort error', () => {
    const [original, other] = [
      new DOMException('full', 'QuotaExceededError'),
      new TypeError('boom'),
    ];
    const failure = (() => {
      try {
        return safeAbort(
          {
            abort: () => {
              throw other;
            },
          },
          original,
        );
      } catch (e) {
        return e;
      }
    })();
    expect(failure).toMatchObject({ details: { reason: 'abort-failed' } });
    const { cause } = failure as StorageError;
    expect(cause).toBeInstanceOf(AggregateError);
    expect((cause as AggregateError).errors).toEqual([original, other]);
  });
});

/** Makes the `n`-th `IDBObjectStore.add` (1-based) of the test throw `failure` instead of placing its request. */
function failNthAdd(n: number, failure: unknown): void {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- re-applied below with the store as `this`
  const add = IDBObjectStore.prototype.add;
  let calls = 0;
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore['add']>
  ) {
    calls += 1;
    if (calls === n) throw failure;
    return add.apply(this, args);
  });
}

describe('committing: request failures mid-commit', () => {
  it('rolls back the first change when the second write fails on the backend (QuotaExceededError)', async () => {
    const { store } = await newStore();
    const full = new DOMException('full', 'QuotaExceededError');
    failNthAdd(2, full);
    const set = ChangeSet.empty
      .put('player', player(1, 'Ann'), null)
      .put('player', player(2, 'Bob'), null);
    const failure = await failureOf(store.commit(set));
    vi.restoreAllMocks();
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'request-failed' },
      cause: full,
    });
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('rolls back the first change and passes a DataError (a bug) on unchanged', async () => {
    const { store } = await newStore();
    const bad = new DOMException('bad key', 'DataError');
    failNthAdd(2, bad);
    const set = ChangeSet.empty
      .put('player', player(1, 'Ann'), null)
      .put('player', player(2, 'Bob'), null);
    const failure = await failureOf(store.commit(set));
    vi.restoreAllMocks();
    expect(failure).toBe(bad);
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('reports the transaction error (not AbortError) of a transaction the backend aborted', async () => {
    const { store } = await newStore();
    const full = new DOMException('full', 'QuotaExceededError');
    afterAdd((_, objectStore) => {
      const tx = objectStore.transaction;
      Object.defineProperty(tx, 'error', { value: full });
      tx.abort();
    });
    const failure = await failureOf(
      store.commit(ChangeSet.empty.put('player', player(1, 'A'), null)),
    );
    vi.restoreAllMocks();
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-aborted' },
      cause: full,
    });
  });

  it('reports a stored record that fails its schema as STORAGE_CORRUPTED, not as a conflict', async () => {
    const { name, store } = await newStore();
    const ann = player(1, 'Ann');
    await rawPut(name, 'player', { ...ann, version: 1, displayName: ' padded ' });
    const failure = await failureOf(store.commit(ChangeSet.empty.put('player', ann, 1)));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: ann.id },
    });
  });
});

// A close by another connection's upgrade (`version-change`) is covered in migrations.spec.ts.
describe('closed connections', () => {
  it('fails every call with closed-by-browser once the browser closed the connection', async () => {
    let db: IDBDatabase | undefined;
    const factory = {
      open: (name: string, version?: number) => {
        const req = indexedDB.open(name, version);
        req.addEventListener('success', () => {
          db = req.result;
        });
        return req;
      },
    } as IDBFactory;
    const store = await openIndexedDbStore({ name: nextName(), factory });
    opened.push(store);
    if (db === undefined) throw new Error('no connection captured');
    db.close();
    db.onclose?.call(db, new Event('close'));
    const failure = await failureOf(store.read((tx) => tx.all('player')));
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'closed-by-browser' },
    });
  });
});
