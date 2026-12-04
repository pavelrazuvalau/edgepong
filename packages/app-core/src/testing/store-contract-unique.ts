import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';
import { conflictsOf, contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** Unique indexes reject a second record with the same key, like a version conflict. */
export function describeUniqueContract(makeStore: () => Promise<Store>): void {
  describe('unique indexes', () => {
    it('allows one membership per league and player', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, otherLeague, ann] = [f.leagueId(), f.leagueId(), f.playerId()];
      const first = f.membership(league, ann);
      const elsewhere = f.membership(otherLeague, ann);
      const both = ChangeSet.empty
        .put('membership', first, null)
        .put('membership', elsewhere, null);
      expectCommitted(await store.commit(both));
      const second = f.membership(league, ann);
      const clash = ChangeSet.empty.put('membership', second, null);
      expect(conflictsOf(await store.commit(clash))).toEqual([
        { kind: 'membership', id: second.id },
      ]);
      expect(await store.read((tx) => tx.get('membership', second.id))).toBeUndefined();
    });

    it('rejects a clash inside one change set and writes none of it', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, ann] = [f.leagueId(), f.playerId()];
      const [first, second] = [f.membership(league, ann), f.membership(league, ann)];
      const set = ChangeSet.empty.put('membership', first, null).put('membership', second, null);
      expect(conflictsOf(await store.commit(set))).toEqual([{ kind: 'membership', id: second.id }]);
      expect(await store.read((tx) => tx.all('membership'))).toEqual([]);
    });

    it('allows one match event per event id', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const matchId = f.matchId();
      const first = f.matchEvent(matchId, 1);
      expectCommitted(await store.commit(ChangeSet.empty.put('matchEvent', first, null)));
      const repeated = f.matchEvent(matchId, 2, first.eventId);
      const clash = ChangeSet.empty.put('matchEvent', repeated, null);
      expect(conflictsOf(await store.commit(clash))).toEqual([
        { kind: 'matchEvent', id: repeated.id },
      ]);
    });

    it('allows one match event per match and seq', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const matchId = f.matchId();
      expectCommitted(
        await store.commit(ChangeSet.empty.put('matchEvent', f.matchEvent(matchId, 1), null)),
      );
      const sameSeq = f.matchEvent(matchId, 1);
      const clash = ChangeSet.empty.put('matchEvent', sameSeq, null);
      expect(conflictsOf(await store.commit(clash))).toEqual([
        { kind: 'matchEvent', id: sameSeq.id },
      ]);
      const otherMatch = f.matchEvent(f.matchId(), 1);
      expectCommitted(await store.commit(ChangeSet.empty.put('matchEvent', otherMatch, null)));
    });
  });
}
