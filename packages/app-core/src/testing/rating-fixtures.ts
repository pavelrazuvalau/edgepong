import type { PlayerId } from '@edgepong/domain';
import { addMember } from '../leagues/index.js';
import { refreshRating } from '../rating/index.js';
import { ChangeSet, type RecordDraft } from '../shared/change-set.js';
import type { RecordKind, RecordMap } from '../shared/records.js';
import type { Store } from '../shared/store.js';
import type { leagueWithTwo } from './match-fixtures.js';
import { seedPlayer } from './use-case-setup.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

/**
 * Corrupts stored data on purpose (spec files only): rewrites record `id` of `kind` with `patch` straight
 * through the store, bypassing every command.
 */
export async function overwrite<K extends RecordKind>(
  store: Store,
  kind: K,
  id: string,
  patch: Partial<RecordDraft<K>>,
): Promise<void> {
  const current = await store.read((tx) => tx.get(kind, id));
  if (current === undefined) throw new Error(`overwrite: no ${kind} ${id}`);
  const { version, ...fields } = current;
  // A draft of the same kind with some fields replaced is still a draft of that kind.
  const draft = { ...fields, ...patch } as unknown as RecordDraft<K>;
  const committed = await store.commit(ChangeSet.empty.put(kind, draft, version));
  if (!committed.ok) throw new Error(`overwrite: commit of ${kind} ${id} failed`);
}

/** Writes a new record straight through the store (spec files only). */
export async function insert<K extends RecordKind>(
  store: Store,
  kind: K,
  record: RecordDraft<K>,
): Promise<void> {
  const committed = await store.commit(ChangeSet.empty.put(kind, record, null));
  if (!committed.ok) throw new Error(`insert: commit of ${kind} ${record.id} failed`);
}

/** Deletes record `id` of `kind` straight through the store (spec files only). */
export async function removeRecord(store: Store, kind: RecordKind, id: string): Promise<void> {
  const current: RecordMap[RecordKind] | undefined = await store.read((tx) => tx.get(kind, id));
  if (current === undefined) throw new Error(`removeRecord: no ${kind} ${id}`);
  const committed = await store.commit(ChangeSet.empty.remove(kind, id, current.version));
  if (!committed.ok) throw new Error(`removeRecord: commit of ${kind} ${id} failed`);
}

/** Runs `rating.refresh` for the league of `s` and fails the test when it does not succeed. */
export async function refresh(s: Setup, full = false): Promise<void> {
  const r = await refreshRating(s.deps)(s.ctx, { leagueId: s.leagueId, full });
  if (!r.ok) throw new Error(`refresh: ${r.error.code}`);
}

/** Seeds player `n` (`seedPlayer`) and adds them to the league of `s`; returns their id. */
export async function seedMember(s: Setup, n: number): Promise<PlayerId> {
  const playerId = await seedPlayer(s.deps, n);
  const added = await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
  if (!added.ok) throw new Error(`seedMember: ${added.error.code}`);
  return playerId;
}

/** The stored rating projection of the league of `s`. */
export const storedRating = (s: Setup) =>
  s.deps.store.read(async (tx) => ({
    entries: await tx.byIndex('ratingEntry', 'byLeague', s.leagueId),
    standings: await tx.byIndex('ratingStanding', 'byLeague', s.leagueId),
    state: await tx.get('ratingState', s.leagueId),
  }));
