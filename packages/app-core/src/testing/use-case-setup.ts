import type { PlayerId } from '@edgepong/domain';
import { ChangeSet } from '../shared/change-set.js';
import type { Ctx } from '../shared/ctx.js';
import type { CoreDeps } from '../shared/deps.js';
import { FakeClock } from './fake-clock.js';
import { createInMemoryStore } from './in-memory-store.js';
import { RecordingLogger } from './recording-logger.js';
import { SequentialIds } from './sequential-ids.js';

/** The acting player of `setup()`; `seedPlayer` creates the record. */
export const ACTOR_ID = '00000000-0001-7000-8000-000000000001' as PlayerId;

/** Test wiring for use cases (spec files only): in-memory store, fake clock, sequential ids, recording logger. */
export const setup = () => {
  const clock = new FakeClock();
  const logger = new RecordingLogger();
  const deps: CoreDeps = { store: createInMemoryStore(), clock, ids: new SequentialIds(), logger };
  const ctx: Ctx = { actor: ACTOR_ID };
  return { deps, ctx, clock, logger };
};

/** Writes a player record straight to the store (`n` makes the id and name distinct); returns its id. */
export async function seedPlayer(
  deps: CoreDeps,
  n: number,
  id: PlayerId = `00000000-${String(n).padStart(4, '0')}-7000-8000-000000000001` as PlayerId,
): Promise<PlayerId> {
  const now = deps.clock.now();
  const player = {
    id,
    displayName: `Player ${n}`,
    color: '#aabbcc',
    initials: `P${n}`,
    accountId: null,
    createdAt: now,
    updatedAt: now,
  } as const;
  const committed = await deps.store.commit(ChangeSet.empty.put('player', player, null));
  if (!committed.ok) throw new Error('seedPlayer: commit failed');
  return id;
}
