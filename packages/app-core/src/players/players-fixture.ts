import type { PlayerId } from '@edgepong/domain';
import type { CoreDeps } from '../shared/deps.js';
import type { Ctx } from '../shared/ctx.js';
import { FakeClock } from '../testing/fake-clock.js';
import { createInMemoryStore } from '../testing/in-memory-store.js';
import { RecordingLogger } from '../testing/recording-logger.js';
import { SequentialIds } from '../testing/sequential-ids.js';

/** Test wiring for the player use cases (spec files only). */
export const setup = () => {
  const clock = new FakeClock();
  const logger = new RecordingLogger();
  const deps: CoreDeps = { store: createInMemoryStore(), clock, ids: new SequentialIds(), logger };
  const ctx: Ctx = { actor: '00000000-0001-7000-8000-000000000001' as PlayerId };
  return { deps, ctx, clock, logger };
};

export const ann = { displayName: 'Ann', color: '#aabbcc', initials: 'A' };
