import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';
import { conflictsOf, contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** `ChangeSet.replaceScope`: the rating projection of one league is rewritten as a whole. */
export function describeScopeContract(makeStore: () => Promise<Store>): void {
  describeScopeRewrites(makeStore);
  describeScopeEdges(makeStore);
  describeScopeRollback(makeStore);
}

/** A league's rating rows are replaced as a whole, other leagues untouched. */
function describeScopeRewrites(makeStore: () => Promise<Store>): void {
  describe('commit: league scopes', () => {
    it('replaces the rating rows of one league only', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [l1, l2] = [f.leagueId(), f.leagueId()];
      const [ann, bob] = [f.playerId(), f.playerId()];
      const other = f.standing(l2, ann, 1500);
      const before = ChangeSet.empty
        .replaceScope('ratingStanding', l1, [f.standing(l1, ann, 1510), f.standing(l1, bob, 1490)])
        .replaceScope('ratingStanding', l2, [other]);
      expectCommitted(await store.commit(before));
      const fresh = f.standing(l1, bob, 1520);
      expectCommitted(
        await store.commit(ChangeSet.empty.replaceScope('ratingStanding', l1, [fresh])),
      );
      const rows = await store.read(async (tx) => ({
        l1: await tx.byIndex('ratingStanding', 'byLeague', l1),
        l2: await tx.byIndex('ratingStanding', 'byLeague', l2),
      }));
      expect(rows).toEqual({ l1: [{ ...fresh, version: 1 }], l2: [{ ...other, version: 1 }] });
    });

    it('replaces the rating entries of one league', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [l1, l2, m1, m2] = [f.leagueId(), f.leagueId(), f.matchId(), f.matchId()];
      const [ann, bob] = [f.playerId(), f.playerId()];
      const kept = f.entry(l2, m2, ann);
      const before = ChangeSet.empty
        .replaceScope('ratingEntry', l1, [f.entry(l1, m1, ann), f.entry(l1, m1, bob)])
        .replaceScope('ratingEntry', l2, [kept]);
      expectCommitted(await store.commit(before));
      const fresh = { ...f.entry(l1, m1, bob), delta: -10, after: 1490 };
      expectCommitted(await store.commit(ChangeSet.empty.replaceScope('ratingEntry', l1, [fresh])));
      const rows = await store.read((tx) => tx.all('ratingEntry'));
      const want = [fresh, kept].map((r) => ({ ...r, version: 1 }));
      expect(rows).toEqual(want.sort((a, b) => (a.id < b.id ? -1 : 1)));
    });
  });
}

/** `replaceScope` edge cases: an empty scope, an id held by another league. */
function describeScopeEdges(makeStore: () => Promise<Store>): void {
  describe('commit: league scope edges', () => {
    it('empties the scope of a league with no records', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [l1, l2, ann] = [f.leagueId(), f.leagueId(), f.playerId()];
      const other = f.standing(l2, ann, 1500);
      const before = ChangeSet.empty
        .replaceScope('ratingStanding', l1, [f.standing(l1, ann, 1510)])
        .replaceScope('ratingStanding', l2, [other]);
      expectCommitted(await store.commit(before));
      expectCommitted(await store.commit(ChangeSet.empty.replaceScope('ratingStanding', l1, [])));
      expect(await store.read((tx) => tx.all('ratingStanding'))).toEqual([
        { ...other, version: 1 },
      ]);
    });

    it('rejects a scoped id that another league holds and writes none of the set', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [l1, l2, matchId, ann] = [f.leagueId(), f.leagueId(), f.matchId(), f.playerId()];
      const held = f.entry(l1, matchId, ann);
      expectCommitted(await store.commit(ChangeSet.empty.replaceScope('ratingEntry', l1, [held])));
      const clash = f.entry(l2, matchId, ann);
      const set = ChangeSet.empty
        .put('player', f.player(), null)
        .replaceScope('ratingEntry', l2, [clash]);
      expect(conflictsOf(await store.commit(set))).toEqual([{ kind: 'ratingEntry', id: clash.id }]);
      const after = await store.read(async (tx) => ({
        entries: await tx.all('ratingEntry'),
        players: await tx.all('player'),
      }));
      expect(after).toEqual({ entries: [{ ...held, version: 1 }], players: [] });
    });
  });
}

/** A failing `replaceScope` set writes nothing: the old rating rows stay. */
function describeScopeRollback(makeStore: () => Promise<Store>): void {
  describe('commit: league scope rollback', () => {
    it('throws on an invalid scoped record and keeps the old rows', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [l1, ann, bob] = [f.leagueId(), f.playerId(), f.playerId()];
      const old = f.standing(l1, ann, 1510);
      expectCommitted(
        await store.commit(ChangeSet.empty.replaceScope('ratingStanding', l1, [old])),
      );
      const invalid = { ...f.standing(l1, bob, 1490), ratedMatches: -1 };
      await expect(
        store.commit(ChangeSet.empty.replaceScope('ratingStanding', l1, [invalid])),
      ).rejects.toMatchObject({ code: 'STORAGE_CORRUPTED', details: { kind: 'ratingStanding' } });
      expect(await store.read((tx) => tx.all('ratingStanding'))).toEqual([{ ...old, version: 1 }]);
    });

    it('keeps the old rows when a stale ratingState in the same set conflicts', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [l1, ann] = [f.leagueId(), f.playerId()];
      const old = f.standing(l1, ann, 1510);
      const state = {
        id: l1,
        createdAt: 0,
        updatedAt: 0,
        appliedHistoryVersion: 1,
        calculatorParamsHash: 'h',
      };
      const first = ChangeSet.empty
        .replaceScope('ratingStanding', l1, [old])
        .put('ratingState', state, null);
      expectCommitted(await store.commit(first));
      expectCommitted(await store.commit(ChangeSet.empty.put('ratingState', state, 1)));
      const stale = ChangeSet.empty
        .replaceScope('ratingStanding', l1, [f.standing(l1, ann, 1600)])
        .put('ratingState', { ...state, appliedHistoryVersion: 2 }, 1);
      expect(conflictsOf(await store.commit(stale))).toEqual([{ kind: 'ratingState', id: l1 }]);
      expect(await store.read((tx) => tx.all('ratingStanding'))).toEqual([{ ...old, version: 1 }]);
    });
  });
}
