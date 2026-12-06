import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { LeagueId } from '../shared/ids.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx, Store } from '../shared/store.js';
import { contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** Every player name and every league history `[id, version]` of the store. */
const contentOf = (store: Store) =>
  store.read(async (tx) => ({
    players: (await tx.all('player')).map((p) => p.displayName),
    histories: (await tx.all('leagueHistory')).map((h) => [h.id, h.version]),
  }));

/** A store with players Ann and Bob and the history of one league at version 1. */
async function seeded(store: Store) {
  const f = contractFixtures();
  const leagueId = f.leagueId();
  const set = ChangeSet.empty
    .put('player', f.player('Ann'), null)
    .put('player', f.player('Bob'), null)
    .put('leagueHistory', { id: leagueId, createdAt: 1, updatedAt: 1 }, null);
  expectCommitted(await store.commit(set));
  return { f, leagueId };
}

/** The history of `leagueId` one version past the one `tx` reads (1 without one). */
async function forward(tx: ReadTx, leagueId: LeagueId) {
  const current = await tx.get('leagueHistory', leagueId);
  const version = (current?.version ?? 0) + 1;
  return { leagueHistory: [{ id: leagueId, createdAt: 1, updatedAt: 2, version }] };
}

/**
 * `Store.replaceAll` with `within` (spec 4b §6.4, the import's history watermarks): `within` runs once inside the
 * same transaction, before anything is deleted, and its records are written with the given ones.
 */
export function describeReplaceAllWithinContract(makeStore: () => Promise<Store>): void {
  describe('replaceAll: within', () => {
    it('runs within once over the old data and writes its records with the given ones', async () => {
      const store = await makeStore();
      const { f, leagueId } = await seeded(store);
      const seen: number[] = [];
      await store.replaceAll({ player: [{ ...f.player('Cat'), version: 1 }] }, async (tx) => {
        seen.push(await tx.count('player'));
        return forward(tx, leagueId);
      });
      expect(seen).toEqual([2]);
      expect(await contentOf(store)).toEqual({ players: ['Cat'], histories: [[leagueId, 2]] });
    });

    it('orders a commit placed during within after the replace, never in between', async () => {
      const store = await makeStore();
      const { leagueId } = await seeded(store);
      const bump = ChangeSet.empty.put(
        'leagueHistory',
        { id: leagueId, createdAt: 1, updatedAt: 3 },
        1,
      );
      let committing: ReturnType<Store['commit']> | undefined;
      await store.replaceAll({}, (tx) => {
        committing = store.commit(bump);
        return forward(tx, leagueId);
      });
      const committed = await (committing ?? Promise.reject(new Error('commit not started')));
      // Landed after: the replace wrote version 2, so the commit expecting 1 conflicts. Had it landed in between,
      // it would have written 2 too and been wiped while reporting success.
      expect(committed.ok).toBe(false);
      expect((await contentOf(store)).histories).toEqual([[leagueId, 2]]);
    });

    it('sees a commit that landed before it and moves past it', async () => {
      const store = await makeStore();
      const { leagueId } = await seeded(store);
      const bump = ChangeSet.empty.put(
        'leagueHistory',
        { id: leagueId, createdAt: 1, updatedAt: 3 },
        1,
      );
      const committing = store.commit(bump);
      const replacing = store.replaceAll({}, (tx) => forward(tx, leagueId));
      expectCommitted(await committing);
      await replacing;
      expect((await contentOf(store)).histories).toEqual([[leagueId, 3]]);
    });
  });
  describeWithinFailures(makeStore);
}

/** A failing `within`, or a bad record of it, writes nothing: the old data stays. */
function describeWithinFailures(makeStore: () => Promise<Store>): void {
  describe('replaceAll: within failures', () => {
    it('rejects a record of within that fails its schema and keeps the old data', async () => {
      const store = await makeStore();
      const { f } = await seeded(store);
      const old = await contentOf(store);
      const bad = { ...f.player('Cat'), version: 1, displayName: '' };
      const failure = await store
        .replaceAll({}, () => Promise.resolve({ player: [bad] }))
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(failure).toBeInstanceOf(StorageError);
      expect(failure).toMatchObject({
        code: 'STORAGE_CORRUPTED',
        details: { kind: 'player', id: bad.id, reason: 'invalid-record' },
      });
      expect(await contentOf(store)).toEqual(old);
    });

    it('passes a failure of within through unchanged and keeps the old data', async () => {
      const store = await makeStore();
      await seeded(store);
      const old = await contentOf(store);
      const boom = new Error('within failed');
      const failure = await store
        .replaceAll({}, () => Promise.reject(boom))
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(failure).toBe(boom);
      expect(await contentOf(store)).toEqual(old);
    });
  });
}
