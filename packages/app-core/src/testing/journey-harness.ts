import type { PlayerId, Result } from '@edgepong/domain';
import { createAppCore, type AppCore } from '../composition.js';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { Ctx } from '../shared/ctx.js';
import type { IdGenerator } from '../shared/id-generator.js';
import type { Store } from '../shared/store.js';
import { FakeClock } from './fake-clock.js';
import { interposingStore, type InterposingStore } from './racing-store.js';
import { RecordingLogger, type LogLine } from './recording-logger.js';
import { SequentialIds } from './sequential-ids.js';

/** A factory for a new, empty store; journeys and invariants run against every implementation. */
export type MakeStore = () => Promise<Store>;

/** The ctx of `profile.setUp`, which runs before there is an actor (it reads none). */
export const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

/** An app core over a new store, with deterministic time and ids and a recording logger. */
export interface Harness {
  readonly core: AppCore;
  readonly racing: InterposingStore;
  readonly clock: FakeClock;
  readonly logger: RecordingLogger;
}

/** `ids`: another device of the same test passes its own (e.g. `new SequentialIds(0x1_0000)`) to mint other ids. */
export async function openCore(
  makeStore: MakeStore,
  ids: IdGenerator = new SequentialIds(),
): Promise<Harness> {
  const racing = interposingStore(await makeStore());
  const clock = new FakeClock();
  const logger = new RecordingLogger();
  const core = createAppCore({ store: racing.store, clock, ids, logger });
  return { core, racing, clock, logger };
}

/** The value of `r`, or a thrown error naming `what` and the error code. */
export function must<T>(r: Result<T, AppCoreError>, what: string): T {
  if (!r.ok) throw new Error(`${what}: ${r.error.code}`);
  return r.value;
}

/** Sets up the profile "me" and returns its ctx. */
export async function setUpMe(h: Harness, displayName = 'Ann'): Promise<Ctx> {
  const input = { displayName, color: '#aa3344', initials: displayName.slice(0, 1) };
  const profile = must(await h.core.profile.setUp(BEFORE_PROFILE, input), 'profile.setUp');
  // `ProfileView.actor` is the id `profile.setUp` minted: a `PlayerId`.
  return { actor: profile.actor as PlayerId };
}

/** Creates player `displayName` and returns its id. */
export async function newPlayer(h: Harness, ctx: Ctx, displayName: string): Promise<PlayerId> {
  const input = { displayName, color: '#3355aa', initials: displayName.slice(0, 1) };
  return must(await h.core.players.create(ctx, input), 'players.create').id as PlayerId;
}

/** Creates league `name` owned by the actor, with `members` added; returns its id. */
export async function newLeague(
  h: Harness,
  ctx: Ctx,
  name: string,
  members: readonly PlayerId[],
): Promise<string> {
  const leagueId = must(await h.core.leagues.create(ctx, { name }), 'leagues.create').id;
  for (const playerId of members) {
    must(await h.core.leagues.addMember(ctx, { leagueId, playerId }), 'leagues.addMember');
  }
  return leagueId;
}

/** `value`, or a thrown error naming `what` when it is missing (setup and assertions only). */
export function defined<T>(value: T | null | undefined, what: string): T {
  if (value === undefined || value === null) throw new Error(`missing: ${what}`);
  return value;
}

/** One log line as text, for the journey showcase: `level event {fields}`. */
export const formatLine = (l: LogLine): string =>
  `${l.level.padEnd(5)} ${l.event} ${JSON.stringify(l.fields)}`;

/**
 * A tournament view without its version, for comparing a device with its import: the import rebuilds the match
 * watermark forward past the device's (spec 4b §6.1), so `"<tournament>.<history>"` differs by design.
 */
export const unversioned = <T extends { readonly version: string }>(
  view: T,
): Omit<T, 'version'> => ({
  ...view,
  version: undefined,
});
