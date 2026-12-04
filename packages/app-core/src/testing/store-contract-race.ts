import type { Result } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { ConcurrentModification, Store } from '../shared/store.js';
import { conflictsOf, contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** The one rejected commit of `results` (fails the test when there is none). */
function lostOf(results: readonly Result<void, ConcurrentModification>[]) {
  const lost = results.find((r) => !r.ok);
  if (lost === undefined) throw new Error('expected one commit to lose');
  return lost;
}

/** Two writers decide from the same snapshot: the first commit wins, the second loses as a whole. */
export function describeRaceContract(makeStore: () => Promise<Store>): void {
  describeSequentialRace(makeStore);
  describeConcurrentRace(makeStore);
  describeConflictReporting(makeStore);
}

function describeSequentialRace(makeStore: () => Promise<Store>): void {
  describe('commit: concurrent writers', () => {
    it('lets one of two results bump the league history and rejects the other whole', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const league = f.leagueId();
      const pair = [f.playerId(), f.playerId()] as const;
      const history = { id: league, createdAt: 0, updatedAt: 0 };
      expectCommitted(await store.commit(ChangeSet.empty.put('leagueHistory', history, null)));
      const seen = await store.read((tx) => tx.get('leagueHistory', league));
      const at = seen?.version ?? 0;
      const [first, second] = [f.match(league, pair, 1), f.match(league, pair, 2)];
      const tab = (match: typeof first) =>
        ChangeSet.empty.put('match', match, null).put('leagueHistory', history, at);
      expectCommitted(await store.commit(tab(first)));
      const lost = conflictsOf(await store.commit(tab(second)));
      expect(lost).toEqual([{ kind: 'leagueHistory', id: league }]);
      const after = await store.read(async (tx) => ({
        version: (await tx.get('leagueHistory', league))?.version,
        matches: (await tx.all('match')).map((m) => m.id),
      }));
      expect(after).toEqual({ version: 2, matches: [first.id] });
    });
  });
}

/** Two commits run at once (both from one snapshot): IndexedDB serializes them, the core sees one winner. */
function describeConcurrentRace(makeStore: () => Promise<Store>): void {
  describe('commit: concurrent writers at once', () => {
    it('of two commits from one snapshot run at once, one wins and the other writes nothing', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const league = f.leagueId();
      const pair = [f.playerId(), f.playerId()] as const;
      const history = { id: league, createdAt: 0, updatedAt: 0 };
      expectCommitted(await store.commit(ChangeSet.empty.put('leagueHistory', history, null)));
      const [first, second] = [f.match(league, pair, 1), f.match(league, pair, 2)];
      const tab = (match: typeof first) =>
        ChangeSet.empty.put('match', match, null).put('leagueHistory', history, 1);
      const results = await Promise.all([store.commit(tab(first)), store.commit(tab(second))]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(conflictsOf(lostOf(results))).toEqual([{ kind: 'leagueHistory', id: league }]);
      const after = await store.read(async (tx) => ({
        version: (await tx.get('leagueHistory', league))?.version,
        matches: (await tx.all('match')).length,
      }));
      expect(after).toEqual({ version: 2, matches: 1 });
    });

    it('of two event batches claiming one seq at once, one wins and the other writes nothing', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const matchId = f.matchId();
      expectCommitted(
        await store.commit(ChangeSet.empty.put('matchEvent', f.matchEvent(matchId, 1), null)),
      );
      const batch = () =>
        ChangeSet.empty
          .put('matchEvent', f.matchEvent(matchId, 2), null)
          .put('matchEvent', f.matchEvent(matchId, 3), null);
      const [one, two] = [batch(), batch()];
      const results = await Promise.all([store.commit(one), store.commit(two)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(conflictsOf(lostOf(results))).toContainEqual(
        expect.objectContaining({ kind: 'matchEvent' }),
      );
      const events = await store.read((tx) => tx.byIndex('matchEvent', 'byMatch', matchId));
      const winner = results[0]?.ok === true ? one : two;
      const idsOf = (set: ChangeSet) => set.changes.map((c) => (c.op === 'put' ? c.record.id : ''));
      expect(events.map((e) => e.seq)).toEqual([1, 2, 3]);
      expect(events.slice(1).map((e) => e.id)).toEqual(idsOf(winner));
    });
  });
}

/**
 * A rejected set names at least its first conflict: the in-memory store reports every conflict, IndexedDB stops at
 * the first. Callers must not depend on the count.
 */
function describeConflictReporting(makeStore: () => Promise<Store>): void {
  describe('commit: conflict reporting', () => {
    it('reports at least the first conflict of a set with several (callers must not depend on the count)', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [ann, bob] = [f.player('Ann'), f.player('Bob')];
      expectCommitted(
        await store.commit(ChangeSet.empty.put('player', ann, null).put('player', bob, null)),
      );
      const stale = ChangeSet.empty.put('player', ann, 5).put('player', bob, 5);
      const conflicts = conflictsOf(await store.commit(stale));
      expect(conflicts[0]).toEqual({ kind: 'player', id: ann.id });
      expect(conflicts.length).toBeGreaterThanOrEqual(1);
      expect(conflicts.length).toBeLessThanOrEqual(2);
    });
  });
}
