import { createAppCore, type AppCore, type AppCoreError, type Ctx } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import type { PlayerId, Result } from '@edgepong/domain';
import { scoringPresets } from '@edgepong/domain/scoring';
import { noopLogger, systemClock, uuidV7Ids, type CoreServices } from '../../shared/api/core';
import type { RandomSource } from '../../shared/lib/random';

/** The acting player before the profile exists (`profile.setUp` makes the real one). */
const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

function must<T>(r: Result<T, AppCoreError>): T {
  if (!r.ok) throw new Error(`catalog: ${r.error.code}`);
  return r.value;
}

export type PrototypeWorld = {
  core: AppCore;
  ctx: Ctx;
  /** Mints the score events' ids (the CoreProvider's `ids`). */
  ids: CoreServices['ids'];
  leagueId: string;
  players: { me: string; igor: string; anna: string };
};

/**
 * The prototype's world (spec §13): a real app core over the in-memory store on the system clock, ids drawn from
 * `random`; "me" is Pavel, with Igor and "Анна Кузнецова" (a Cyrillic name) in the league "Office", whose
 * default rules are best of three to 11.
 */
export async function createPrototypeWorld(opts: {
  random: RandomSource;
}): Promise<PrototypeWorld> {
  const ids = uuidV7Ids(opts.random, systemClock);
  const core = createAppCore({
    store: createInMemoryStore(),
    clock: systemClock,
    ids,
    logger: noopLogger,
  });
  const me = must(
    await core.profile.setUp(BEFORE_PROFILE, {
      displayName: 'Pavel',
      color: '#aa3344',
      initials: 'P',
    }),
  );
  const ctx: Ctx = { actor: me.actor as PlayerId };
  const igor = must(
    await core.players.create(ctx, { displayName: 'Igor', color: '#3355aa', initials: 'I' }),
  );
  const anna = must(
    await core.players.create(ctx, {
      displayName: 'Анна Кузнецова',
      color: '#227755',
      initials: 'АК',
    }),
  );
  const bo3 = scoringPresets.get('ittf-11');
  if (!bo3.ok) throw new Error('catalog: no scoring preset ittf-11');
  const league = must(
    await core.leagues.create(ctx, { name: 'Office', defaultRules: bo3.value.rules(2) }),
  );
  for (const playerId of [igor.id, anna.id]) {
    must(await core.leagues.addMember(ctx, { leagueId: league.id, playerId }));
  }
  return {
    core,
    ctx,
    ids,
    leagueId: league.id,
    players: { me: me.actor, igor: igor.id, anna: anna.id },
  };
}
