import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import { StorageError } from '../shared/storage-error.js';
import { createInMemoryStore } from './in-memory-store.js';
import { describeStoreContract } from './store-contract.js';
import { contractFixtures } from './store-contract-fixtures.js';

describeStoreContract('in-memory', () => Promise.resolve(createInMemoryStore()));

describe('in-memory store', () => {
  it('refuses a record that fails its schema and writes nothing of the set', async () => {
    const store = createInMemoryStore();
    const f = contractFixtures();
    const [ann, bad] = [f.player('Ann'), f.player('Bob')];
    const set = ChangeSet.empty
      .put('player', ann, null)
      .put('player', { ...bad, displayName: ' padded ' }, null);
    const failure = await store.commit(set).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: bad.id, reason: 'invalid-record' },
    });
    expect((failure as StorageError).cause).toBeDefined();
    expect(await store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('hands out frozen records', async () => {
    const store = createInMemoryStore();
    const f = contractFixtures();
    const league = f.league();
    await store.commit(ChangeSet.empty.put('league', league, null));
    const read = await store.read((tx) => tx.get('league', league.id));
    expect(Object.isFrozen(read)).toBe(true);
    expect(Object.isFrozen(read?.rating.params)).toBe(true);
  });

  it('rejects duplicate ids in one replaced scope', async () => {
    const store = createInMemoryStore();
    const f = contractFixtures();
    const [l1, l2, ann] = [f.leagueId(), f.leagueId(), f.playerId()];
    const row = f.standing(l1, ann, 1500);
    await store.commit(ChangeSet.empty.replaceScope('ratingStanding', l1, [row]));
    const twice = ChangeSet.empty.replaceScope('ratingStanding', l2, [
      f.standing(l2, ann, 1500),
      f.standing(l2, ann, 1501),
    ]);
    const result = await store.commit(twice);
    expect(result).toMatchObject({ ok: false, error: { code: 'CONCURRENT_MODIFICATION' } });
    expect(await store.read((tx) => tx.byIndex('ratingStanding', 'byLeague', l2))).toEqual([]);
  });
});
