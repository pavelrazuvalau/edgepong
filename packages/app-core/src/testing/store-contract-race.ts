import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';
import { conflictsOf, contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** Two writers decide from the same snapshot: the first commit wins, the second loses as a whole. */
export function describeRaceContract(makeStore: () => Promise<Store>): void {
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
