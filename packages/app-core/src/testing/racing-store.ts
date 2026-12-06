import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';

type Interloper = (store: Store) => Promise<unknown>;

/** A store that can make the next rating refresh lose its race, deterministically. */
export interface InterposingStore {
  readonly store: Store;
  /**
   * Runs `interloper` against the wrapped store once, just before the next commit that writes a `ratingState`
   * goes through: whatever it commits wins, as if another writer had come first.
   */
  beforeNextRatingCommit(interloper: Interloper): void;
  /** Drops an interloper that has not run yet; true when there was one (no rating commit came). */
  disarm(): boolean;
}

/** Wraps any `Store` (only through its port, so it works over every implementation). */
export function interposingStore(inner: Store): InterposingStore {
  let pending: Interloper | undefined;
  const store: Store = {
    read: (fn) => inner.read(fn),
    replaceAll: (records, within) => inner.replaceAll(records, within),
    commit: async (changes) => {
      const interloper = pending;
      if (interloper !== undefined && writesRatingState(changes)) {
        pending = undefined;
        await interloper(inner);
      }
      return inner.commit(changes);
    },
  };
  return {
    store,
    beforeNextRatingCommit: (interloper) => {
      pending = interloper;
    },
    disarm: () => {
      const had = pending !== undefined;
      pending = undefined;
      return had;
    },
  };
}

const writesRatingState = (changes: ChangeSet): boolean =>
  changes.changes.some((c) => c.op === 'put' && c.kind === 'ratingState');

/**
 * Rewrites the `ratingState` of `leagueId` unchanged, so its version moves on: what another writer's refresh
 * from an older snapshot leaves behind. A refresh that read the previous version then conflicts. A league
 * without a projection yet has nothing to rewrite: returns false and writes nothing.
 */
export async function touchRatingState(store: Store, leagueId: string): Promise<boolean> {
  const state = await store.read((tx) => tx.get('ratingState', leagueId));
  if (state === undefined) return false;
  const { version, ...fields } = state;
  const committed = await store.commit(ChangeSet.empty.put('ratingState', fields, version));
  if (!committed.ok) throw new Error(`touchRatingState: commit failed (${committed.error.code})`);
  return true;
}
