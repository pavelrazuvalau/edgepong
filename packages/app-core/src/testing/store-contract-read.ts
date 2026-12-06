import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';
import { contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** Index lookups of `ReadTx.byIndex`: compound keys and prefixes, single fields, multi-entry arrays. */
export function describeLookupContract(makeStore: () => Promise<Store>): void {
  describe('read: index lookups', () => {
    it('orders a compound index by its key, then id, and matches a key prefix', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, other] = [f.leagueId(), f.leagueId()];
      const pair = [f.playerId(), f.playerId()] as const;
      const m300 = f.match(league, pair, 300);
      const m100 = f.match(league, pair, 100);
      const m200 = f.match(league, pair, 200);
      const m100b = f.match(league, pair, 100);
      const elsewhere = f.match(other, pair, 150);
      let set = ChangeSet.empty;
      for (const m of [m100b, elsewhere, m200, m300, m100]) set = set.put('match', m, null);
      expectCommitted(await store.commit(set));
      const ids = await store.read(async (tx) => ({
        league: (await tx.byIndex('match', 'byLeague', league)).map((m) => m.id),
        at100: (await tx.byIndex('match', 'byLeague', [league, 100])).map((m) => m.id),
        none: await tx.byIndex('match', 'byLeague', [league, 999]),
      }));
      expect(ids).toEqual({
        league: [m100.id, m100b.id, m200.id, m300.id],
        at100: [m100.id, m100b.id],
        none: [],
      });
    });

    it('looks up a full compound key and single-field indexes', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, ann, bob] = [f.leagueId(), f.playerId(), f.playerId()];
      const [annIn, bobIn] = [f.membership(league, ann), f.membership(league, bob)];
      const set = ChangeSet.empty.put('membership', bobIn, null).put('membership', annIn, null);
      expectCommitted(await store.commit(set));
      const found = await store.read(async (tx) => ({
        pair: (await tx.byIndex('membership', 'byLeaguePlayer', [league, bob])).map((m) => m.id),
        league: (await tx.byIndex('membership', 'byLeague', league)).map((m) => m.id),
        player: (await tx.byIndex('membership', 'byPlayer', ann)).map((m) => m.id),
      }));
      expect(found).toEqual({ pair: [bobIn.id], league: [annIn.id, bobIn.id], player: [annIn.id] });
    });

    it('finds a match by either player through the multi-entry index', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const league = f.leagueId();
      const [ann, bob, cid] = [f.playerId(), f.playerId(), f.playerId()];
      const asA = f.match(league, [ann, bob], 10);
      const asB = f.match(league, [cid, ann], 5);
      const without = f.match(league, [bob, cid], 1);
      const set = ChangeSet.empty
        .put('match', without, null)
        .put('match', asB, null)
        .put('match', asA, null);
      expectCommitted(await store.commit(set));
      const found = await store.read((tx) => tx.byIndex('match', 'byPlayer', ann));
      expect(found.map((m) => m.id)).toEqual([asA.id, asB.id]);
    });
  });
}

/** The order of `ReadTx.all` and of an index read. */
export function describeOrderContract(makeStore: () => Promise<Store>): void {
  describe('read: order', () => {
    it('lists every record of a kind ordered by id', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob, cid] = [f.player('Ann'), f.player('Bob'), f.player('Cid')];
      const set = ChangeSet.empty
        .put('player', cid, null)
        .put('player', ann, null)
        .put('player', bob, null);
      expectCommitted(await store.commit(set));
      const names = (await store.read((tx) => tx.all('player'))).map((p) => p.displayName);
      expect(names).toEqual(['Ann', 'Bob', 'Cid']);
      expect(await store.read((tx) => tx.all('league'))).toEqual([]);
    });

    it('counts the records of a kind', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const set = ChangeSet.empty
        .put('player', f.player('Ann'), null)
        .put('player', f.player('Bob'), null);
      expectCommitted(await store.commit(set));
      const counts = await store.read(async (tx) => [
        await tx.count('player'),
        await tx.count('league'),
      ]);
      expect(counts).toEqual([2, 0]);
    });

    it('returns a match event log in seq order', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const matchId = f.matchId();
      let set = ChangeSet.empty.put('matchEvent', f.matchEvent(f.matchId(), 1), null);
      for (const seq of [3, 1, 2]) set = set.put('matchEvent', f.matchEvent(matchId, seq), null);
      expectCommitted(await store.commit(set));
      const log = await store.read((tx) => tx.byIndex('matchEvent', 'byMatch', matchId));
      expect(log.map((e) => e.seq)).toEqual([1, 2, 3]);
    });
  });
}

/** Snapshot isolation and copies of `Store.read`. */
export function describeSnapshotContract(makeStore: () => Promise<Store>): void {
  describe('read: isolation', () => {
    it('reads a snapshot: a commit during a read is not visible inside it', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const ann = f.player('Ann');
      expectCommitted(await store.commit(ChangeSet.empty.put('player', ann, null)));
      const rename = ChangeSet.empty.put('player', { ...ann, displayName: 'Anna' }, 1);
      let committed: ReturnType<Store['commit']> | undefined;
      const seen = await store.read(async (tx) => {
        const before = await tx.get('player', ann.id);
        committed = store.commit(rename);
        const after = await tx.get('player', ann.id);
        return [before?.displayName, after?.displayName];
      });
      expect(seen).toEqual(['Ann', 'Ann']);
      expectCommitted(await (committed ?? Promise.reject(new Error('commit not started'))));
      const now = await store.read((tx) => tx.get('player', ann.id));
      expect(now?.displayName).toBe('Anna');
    });

    it('hands out copies: mutating a record read or written does not change the store', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const league = f.league();
      expectCommitted(await store.commit(ChangeSet.empty.put('league', league, null)));
      // The store keeps its own copy: the draft a command built is neither frozen nor shared.
      expect(Reflect.set(league.rating.params, 'k', 99)).toBe(true);
      expect(league.rating.params.k).toBe(99);
      const read = await store.read((tx) => tx.get('league', league.id));
      if (read === undefined) throw new Error('league not stored');
      // A record read is frozen (the set fails) or a copy (the set lands on it alone): either way not the store's.
      const renamed = Reflect.set(read, 'name', 'Mutated');
      const reweighted = Reflect.set(read.rating.params, 'k', 98);
      expect([read.name, read.rating.params.k]).toEqual([
        renamed ? 'Mutated' : 'Office',
        reweighted ? 98 : 20,
      ]);
      const again = await store.read((tx) => tx.get('league', league.id));
      expect(again?.name).toBe('Office');
      expect(again?.rating.params.k).toBe(20);
    });
  });
}
