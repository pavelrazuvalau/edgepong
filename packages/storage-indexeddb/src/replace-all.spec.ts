import { ChangeSet, StorageError, type RecordDraft } from '@edgepong/app-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openIndexedDbStore, type IndexedDbStore } from './index.js';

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

// Deterministic database names (06 §5: no randomness); every store is closed after its test.
let named = 0;
const opened: IndexedDbStore[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const store of opened.splice(0)) store.close();
});

/** A store holding Ann (version 1), so a failed `replaceAll` can be seen to leave her in place. */
async function storeWithAnn() {
  const store = await openIndexedDbStore({ name: `replace-all-${++named}` });
  opened.push(store);
  const ann = player(1, 'Ann');
  expect(await store.commit(ChangeSet.empty.put('player', ann, null))).toEqual({
    ok: true,
    value: undefined,
  });
  const players = () => store.read((tx) => tx.all('player'));
  expect(await players()).toEqual([{ ...ann, version: 1 }]);
  return { store, players, ann };
}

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

describe('replaceAll over IndexedDB (spec 4b §6.4)', () => {
  it('reports a taken key as duplicate-key with the ConstraintError as cause', async () => {
    const { store, players, ann } = await storeWithAnn();
    const bob = { ...player(2, 'Bob'), version: 1 };
    const failure = await failureOf(
      store.replaceAll({ player: [bob, { ...bob, displayName: 'B' }] }),
    );
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: bob.id, reason: 'duplicate-key' },
    });
    expect((failure as StorageError).cause).toMatchObject({ name: 'ConstraintError' });
    expect(await players()).toEqual([{ ...ann, version: 1 }]);
  });

  it('reports a write the backend refuses (QuotaExceededError) as request-failed and keeps the old data', async () => {
    const { store, players, ann } = await storeWithAnn();
    const full = new DOMException('full', 'QuotaExceededError');
    failNthAdd(2, full);
    const records = {
      player: [player(2, 'Bob'), player(3, 'Cat')].map((p) => ({ ...p, version: 1 })),
    };
    const failure = await failureOf(store.replaceAll(records));
    vi.restoreAllMocks();
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'request-failed' },
      cause: full,
    });
    expect(await players()).toEqual([{ ...ann, version: 1 }]);
  });

  it('passes a bug of a write (DataError) on unchanged and keeps the old data', async () => {
    const { store, players, ann } = await storeWithAnn();
    const bad = new DOMException('bad key', 'DataError');
    failNthAdd(1, bad);
    const failure = await failureOf(
      store.replaceAll({ player: [{ ...player(2, 'Bob'), version: 1 }] }),
    );
    vi.restoreAllMocks();
    expect(failure).toBe(bad);
    expect(await players()).toEqual([{ ...ann, version: 1 }]);
  });

  it('reports a transaction the backend aborted after its last request with its error as cause', async () => {
    const { store, players, ann } = await storeWithAnn();
    const full = new DOMException('full', 'QuotaExceededError');
    // eslint-disable-next-line @typescript-eslint/unbound-method -- re-applied below with the store as `this`
    const add = IDBObjectStore.prototype.add;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['add']>
    ) {
      const req = add.apply(this, args);
      req.addEventListener('success', () => {
        Object.defineProperty(this.transaction, 'error', { value: full });
        this.transaction.abort();
      });
      return req;
    });
    const failure = await failureOf(
      store.replaceAll({ player: [{ ...player(2, 'Bob'), version: 1 }] }),
    );
    vi.restoreAllMocks();
    expect(failure).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'transaction-aborted' },
      cause: full,
    });
    expect(await players()).toEqual([{ ...ann, version: 1 }]);
  });

  it('fails after close with reason closed', async () => {
    const { store } = await storeWithAnn();
    store.close();
    const failure = await failureOf(store.replaceAll({}));
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({ code: 'STORAGE_UNAVAILABLE', details: { reason: 'closed' } });
  });
});
