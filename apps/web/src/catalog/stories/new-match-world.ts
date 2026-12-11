import { createAppCore, type AppCoreError, type Ctx } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import type { PlayerId, Result } from '@edgepong/domain';
import { noopLogger, uuidV7Ids, type CoreServices } from '../../shared/api/core';
import { seededRandom } from '../../shared/lib/random';
import { BO3 } from './fake-scorer-session';

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

function must<T>(r: Result<T, AppCoreError>): T {
  if (!r.ok) throw new Error(`catalog: ${r.error.code}`);
  return r.value;
}

export type NewMatchWorld = CoreServices & {
  leagueId: string;
  players: { A: string; B: string };
};

/**
 * A real in-memory core with Anna ("me") and Igor in a best-of-three league, for the entered-result flow story:
 * Continue shows the summary, whose Confirm records the result (`matches.recordResult` with the MT-7
 * confirmation), so the Elo beat reads the real rating projection.
 */
export async function newMatchWorld(): Promise<NewMatchWorld> {
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(12), clock);
  const core = createAppCore({ store: createInMemoryStore(), clock, ids, logger: noopLogger });
  const anna = { displayName: 'Anna', color: '#aa3344', initials: 'A' };
  const me = must(await core.profile.setUp(BEFORE_PROFILE, anna));
  const ctx: Ctx = { actor: me.actor as PlayerId };
  const igor = must(
    await core.players.create(ctx, { displayName: 'Igor', color: '#3355aa', initials: 'I' }),
  );
  const league = must(await core.leagues.create(ctx, { name: 'Office', defaultRules: BO3 }));
  must(await core.leagues.addMember(ctx, { leagueId: league.id, playerId: igor.id }));
  return { core, ctx, ids, leagueId: league.id, players: { A: me.actor, B: igor.id } };
}
