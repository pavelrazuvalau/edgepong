import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';
import { conflictsOf, contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** Optimistic versions of `Store.commit`: a new record, an update, a stale or missing one. */
export function describeVersionContract(makeStore: () => Promise<Store>): void {
  describe('commit: versions', () => {
    it('stores a new record at version 1 and returns it from get', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const ann = f.player();
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const got = await store.read((tx) => tx.get('player', ann.id));
      expect(got).toEqual({ ...ann, version: 1 });
    });

    it('returns undefined for an id that was never stored', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      expect(await store.read((tx) => tx.get('player', f.playerId()))).toBeUndefined();
    });

    it('accepts an empty change set', async () => {
      const store = await makeStore();
      expectCommitted(await store.commit(ChangeSet.empty));
    });

    it('rejects a put of a new record over an existing id', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const ann = f.player();
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const again = ChangeSet.empty.put('player', { ...ann, displayName: 'Bob' }, null);
      expect(conflictsOf(await store.commit(again))).toEqual([{ kind: 'player', id: ann.id }]);
      const got = await store.read((tx) => tx.get('player', ann.id));
      expect(got?.displayName).toBe('Ann');
    });

    it('updates with the stored version and rejects a stale one', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const ann = f.player();
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const renamed = { ...ann, displayName: 'Anna' };
      expectCommitted(await store.commit(ChangeSet.empty.put('player', renamed, 1)));
      const stale = ChangeSet.empty.put('player', { ...ann, displayName: 'Annie' }, 1);
      expect(conflictsOf(await store.commit(stale))).toEqual([{ kind: 'player', id: ann.id }]);
      const got = await store.read((tx) => tx.get('player', ann.id));
      expect(got).toEqual({ ...renamed, version: 2 });
    });

    it('rejects an update of a record that does not exist', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const ann = f.player();
      const update = ChangeSet.empty.put('player', ann, 1);
      expect(conflictsOf(await store.commit(update))).toEqual([{ kind: 'player', id: ann.id }]);
      expect(await store.read((tx) => tx.get('player', ann.id))).toBeUndefined();
    });
  });
}

/** Atomicity, deletes and the append-only event log of `Store.commit`. */
export function describeWriteContract(makeStore: () => Promise<Store>): void {
  describe('commit: writes', () => {
    it('writes nothing of a set with one conflicting change', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob, cid] = [f.player('Ann'), f.player('Bob'), f.player('Cid')];
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const set = ChangeSet.empty
        .put('player', bob, null)
        .put('player', { ...ann, displayName: 'Anna' }, 7)
        .put('player', cid, null);
      expect(conflictsOf(await store.commit(set))).toContainEqual({ kind: 'player', id: ann.id });
      const after = await store.read((tx) => tx.all('player'));
      expect(after).toEqual([{ ...ann, version: 1 }]);
    });

    it('removes a record with the stored version and rejects a stale remove', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob] = [f.player('Ann'), f.player('Bob')];
      const both = ChangeSet.empty.put('player', ann, null).put('player', bob, null);
      expectCommitted(await store.commit(both));
      expectCommitted(await store.commit(ChangeSet.empty.remove('player', ann.id, 1)));
      const stale = ChangeSet.empty.remove('player', bob.id, 2);
      expect(conflictsOf(await store.commit(stale))).toEqual([{ kind: 'player', id: bob.id }]);
      const gone = ChangeSet.empty.remove('player', ann.id, 1);
      expect(conflictsOf(await store.commit(gone))).toEqual([{ kind: 'player', id: ann.id }]);
      expect(await store.read((tx) => tx.all('player'))).toEqual([{ ...bob, version: 1 }]);
    });

    it('keeps the match event log append-only', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const event = f.matchEvent(f.matchId(), 1);
      expectCommitted(await store.commit(ChangeSet.empty.put('matchEvent', event, null)));
      const overwrite = ChangeSet.empty.put('matchEvent', { ...event, recordedAt: 0 }, 1);
      const remove = ChangeSet.empty.remove('matchEvent', event.id, 1);
      const conflict = [{ kind: 'matchEvent', id: event.id }];
      expect(conflictsOf(await store.commit(overwrite))).toEqual(conflict);
      expect(conflictsOf(await store.commit(remove))).toEqual(conflict);
      const got = await store.read((tx) => tx.get('matchEvent', event.id));
      expect(got).toEqual({ ...event, version: 1 });
    });
  });
}

/** `ChangeSet.expect`: a read check that commits only while the record still has the version read. */
export function describeExpectContract(makeStore: () => Promise<Store>): void {
  describe('commit: expect (read checks)', () => {
    it('commits the set when the checked record still has the expected version', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob] = [f.player('Ann'), f.player('Bob')];
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const set = ChangeSet.empty.expect('player', ann.id, 1).put('player', bob, null);
      expectCommitted(await store.commit(set));
      const after = await store.read((tx) => tx.all('player'));
      expect(after).toEqual([
        { ...ann, version: 1 },
        { ...bob, version: 1 },
      ]);
    });

    it('rejects the whole set when the checked record moved on, writing nothing', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob] = [f.player('Ann'), f.player('Bob')];
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const renamed = { ...ann, displayName: 'Anna' };
      expectCommitted(await store.commit(ChangeSet.empty.put('player', renamed, 1)));
      const set = ChangeSet.empty.put('player', bob, null).expect('player', ann.id, 1);
      expect(conflictsOf(await store.commit(set))).toEqual([{ kind: 'player', id: ann.id }]);
      const after = await store.read((tx) => tx.all('player'));
      expect(after).toEqual([{ ...renamed, version: 2 }]);
    });

    it('rejects a check of a record that is gone', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob] = [f.player('Ann'), f.player('Bob')];
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      expectCommitted(await store.commit(ChangeSet.empty.remove('player', ann.id, 1)));
      const set = ChangeSet.empty.expect('player', ann.id, 1).put('player', bob, null);
      expect(conflictsOf(await store.commit(set))).toEqual([{ kind: 'player', id: ann.id }]);
      expect(await store.read((tx) => tx.all('player'))).toEqual([]);
    });

    it('commits a set of checks alone and writes nothing', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const ann = f.player('Ann');
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      expectCommitted(await store.commit(ChangeSet.empty.expect('player', ann.id, 1)));
      expect(await store.read((tx) => tx.all('player'))).toEqual([{ ...ann, version: 1 }]);
    });
  });
}
