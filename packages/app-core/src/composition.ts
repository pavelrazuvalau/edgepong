import { ok, type Result } from '@edgepong/domain';
import { exportData, importData, inspectImport } from './data/index.js';
import {
  addMember,
  createLeague,
  listLeagues,
  listMembers,
  removeMember,
  updateLeagueSettings,
} from './leagues/index.js';
import {
  appendEvents,
  correctResult,
  deleteMatch,
  getMatch,
  listMatches,
  recordResult,
  setRated,
  startMatch,
  verifyMatches,
} from './matches/index.js';
import {
  createPlayer,
  getProfile,
  listPlayers,
  renamePlayer,
  setUpProfile,
} from './players/index.js';
import { leaderboard, playerRatingHistory, refreshRating, verifyRating } from './rating/index.js';
import {
  addEntry,
  cancelTournament,
  correctFixtureResult,
  createTournament,
  deleteTournament,
  drawTournament,
  getTournament,
  listTournaments,
  recordFixtureResult,
  removeEntry,
  startFixtureMatch,
  undoDraw,
  updateTournament,
  voidFixtureMatch,
  withdrawEntry,
} from './tournaments/index.js';
import type { AppCoreError } from './shared/app-core-error.js';
import type { CoreEvent } from './shared/core-event.js';
import type { Ctx } from './shared/ctx.js';
import type { CoreDeps } from './shared/deps.js';
import { logSafely } from './shared/dispatch.js';
import type { Command, Query } from './shared/use-case.js';

/** The output of a command (its `value`) or of a query. */
type OutputOf<U> = U extends Command<infer O> ? O : U extends Query<infer O> ? O : never;

/** One use case as the facade offers it: the caller sees the value of a command, never its events. */
export type Member<U> = (ctx: Ctx, input: unknown) => Promise<Result<OutputOf<U>, AppCoreError>>;

/**
 * The use cases of the app core by context (spec 4a §4, §7; spec 4b §5.2, §6.2), wired to one set of `CoreDeps`. A command's result
 * reflects its commit, whatever its follow-up rating refresh does (see `refreshAfter` in `composition.ts`).
 */
export interface AppCore {
  readonly players: {
    readonly create: Member<typeof createPlayer>;
    readonly rename: Member<typeof renamePlayer>;
    readonly list: Member<typeof listPlayers>;
  };
  readonly profile: {
    readonly setUp: Member<typeof setUpProfile>;
    readonly get: Member<typeof getProfile>;
  };
  readonly leagues: {
    readonly create: Member<typeof createLeague>;
    readonly updateSettings: Member<typeof updateLeagueSettings>;
    readonly addMember: Member<typeof addMember>;
    readonly removeMember: Member<typeof removeMember>;
    readonly list: Member<typeof listLeagues>;
    readonly members: Member<typeof listMembers>;
  };
  readonly matches: {
    readonly start: Member<typeof startMatch>;
    readonly appendEvents: Member<typeof appendEvents>;
    readonly recordResult: Member<typeof recordResult>;
    readonly correctResult: Member<typeof correctResult>;
    readonly setRated: Member<typeof setRated>;
    readonly delete: Member<typeof deleteMatch>;
    readonly get: Member<typeof getMatch>;
    readonly list: Member<typeof listMatches>;
    readonly verify: Member<typeof verifyMatches>;
  };
  readonly rating: {
    readonly refresh: Member<typeof refreshRating>;
    readonly leaderboard: Member<typeof leaderboard>;
    readonly playerHistory: Member<typeof playerRatingHistory>;
    readonly verify: Member<typeof verifyRating>;
  };
  readonly tournaments: {
    readonly create: Member<typeof createTournament>;
    readonly update: Member<typeof updateTournament>;
    readonly addEntry: Member<typeof addEntry>;
    readonly removeEntry: Member<typeof removeEntry>;
    readonly delete: Member<typeof deleteTournament>;
    readonly draw: Member<typeof drawTournament>;
    readonly undoDraw: Member<typeof undoDraw>;
    readonly cancel: Member<typeof cancelTournament>;
    readonly startMatch: Member<typeof startFixtureMatch>;
    readonly recordResult: Member<typeof recordFixtureResult>;
    readonly voidMatch: Member<typeof voidFixtureMatch>;
    readonly correctResult: Member<typeof correctFixtureResult>;
    readonly withdraw: Member<typeof withdrawEntry>;
    readonly list: Member<typeof listTournaments>;
    readonly get: Member<typeof getTournament>;
  };
  readonly data: {
    readonly export: Member<typeof exportData>;
    readonly inspectImport: Member<typeof inspectImport>;
    readonly import: Member<typeof importData>;
  };
}

/**
 * The composition root of the app core (spec 4a §4): every use case bound to `deps`. A command that succeeds
 * with events has the rating of each league in its events refreshed before it returns (spec 4a §5.3); how a
 * failing refresh is handled is described on `refreshAfter`.
 */
export function createAppCore(deps: CoreDeps): AppCore {
  const command = <O>(c: Command<O>) => refreshingCommand(deps, c);
  const query = <O>(q: Query<O>) => q(deps);
  return {
    players: {
      create: command(createPlayer),
      rename: command(renamePlayer),
      list: query(listPlayers),
    },
    profile: { setUp: command(setUpProfile), get: query(getProfile) },
    leagues: {
      create: command(createLeague),
      updateSettings: command(updateLeagueSettings),
      addMember: command(addMember),
      removeMember: command(removeMember),
      list: query(listLeagues),
      members: query(listMembers),
    },
    matches: {
      start: command(startMatch),
      appendEvents: command(appendEvents),
      recordResult: command(recordResult),
      correctResult: command(correctResult),
      setRated: command(setRated),
      delete: command(deleteMatch),
      get: query(getMatch),
      list: query(listMatches),
      verify: query(verifyMatches),
    },
    rating: {
      refresh: command(refreshRating),
      leaderboard: query(leaderboard),
      playerHistory: query(playerRatingHistory),
      verify: query(verifyRating),
    },
    tournaments: {
      create: command(createTournament),
      update: command(updateTournament),
      addEntry: command(addEntry),
      removeEntry: command(removeEntry),
      delete: command(deleteTournament),
      draw: command(drawTournament),
      undoDraw: command(undoDraw),
      cancel: command(cancelTournament),
      startMatch: command(startFixtureMatch),
      recordResult: command(recordFixtureResult),
      voidMatch: command(voidFixtureMatch),
      correctResult: command(correctFixtureResult),
      withdraw: command(withdrawEntry),
      list: query(listTournaments),
      get: query(getTournament),
    },
    // `data.import` refreshes the rating of every imported league itself and reports no events.
    data: {
      export: query(exportData),
      inspectImport: query(inspectImport),
      import: command(importData),
    },
  };
}

/** `command` bound to `deps`, returning its value; its events are dispatched first (the rating refresh). */
export function refreshingCommand<O>(
  deps: CoreDeps,
  command: Command<O>,
): (ctx: Ctx, input: unknown) => Promise<Result<O, AppCoreError>> {
  const run = command(deps);
  return async (ctx, input) => {
    const r = await run(ctx, input);
    if (!r.ok) return r;
    await refreshAfter(deps, ctx, r.value.events);
    return ok(r.value.value);
  };
}

/**
 * Refreshes the rating of each distinct league in `events`, in order (spec 4a §5.3), after their command has
 * committed. The committed write is the truth: no refresh failure turns it into a failure, because a caller that
 * retried a non-idempotent command such as `matches.recordResult` would duplicate it. Every failure is logged,
 * the remaining leagues are still refreshed, and the projection stays detectably stale (queries recompute,
 * `rating.verify` → `fresh: false`) until the next refresh:
 * - a throw — a `StorageError` or anything else — is already logged by the refresh's own dispatch as
 *   `error usecase.failed` (`INTERNAL_ERROR` with `errorName` for a non-storage throw) and is not rethrown;
 * - a lost race (`CONCURRENT_MODIFICATION`) is logged as `warn rating.refresh.conflict`; it is not retried
 *   (spec 4a §5.2): the winner may have read an older history, so the projection can stay stale;
 * - any other error value cannot be an expected failure after a successful commit (e.g. an event naming a league
 *   the refresh cannot find): it is logged as `error rating.refresh.failed { leagueId, errorCode }`.
 */
async function refreshAfter(deps: CoreDeps, ctx: Ctx, events: readonly CoreEvent[]): Promise<void> {
  const refresh = refreshRating(deps);
  for (const leagueId of new Set(events.map((e) => e.leagueId))) {
    let r: Awaited<ReturnType<typeof refresh>>;
    try {
      r = await refresh(ctx, { leagueId });
    } catch {
      // Logged as `usecase.failed` by the refresh's dispatch (see above); the committed result stands.
      continue;
    }
    if (r.ok) continue;
    const { code } = r.error;
    if (code === 'CONCURRENT_MODIFICATION') {
      logSafely((l) => l.warn('rating.refresh.conflict', { leagueId }), deps);
    } else {
      logSafely((l) => l.error('rating.refresh.failed', { leagueId, errorCode: code }), deps);
    }
  }
}
