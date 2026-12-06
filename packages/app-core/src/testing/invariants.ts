import { seededRandom } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { must, openCore, unversioned, type MakeStore } from './journey-harness.js';
import {
  drawCommand,
  isMatchCommand,
  runCommand,
  setUpWorld,
  type Step,
  type World,
} from './random-commands.js';
import { expectedRows, ratingRows } from './rating-oracle.js';
import { expectedProjection, oracleFacts, projectedFacts } from './tournament-oracle.js';

/** Commands per seed. */
const STEPS = 200;

/**
 * The time budget of one seed (measured with the 4b tournament commands): alone a seed takes 0.4–0.9 s on the
 * in-memory store and 1.5–2.5 s on fake-indexeddb, but up to 5.4 s under a full `pnpm test` (every package at
 * once, with coverage), past vitest's default 5 s. 30 s is over five times that worst case for a slower machine,
 * while a hung seed still fails within half a minute.
 */
const SEED_TIMEOUT_MS = 30_000;

/**
 * Checks the levels of truth of one league after a step (spec 4a §5.4); returns whether its projection is
 * stale. (1) every live match's stored outcome equals a re-fold of its events (`matches.verify`); (2) a fresh
 * projection equals a full recompute, a stale one reports only its watermark, and after `rating.refresh` it
 * is fresh; (3) the leaderboard, stale or not, equals a full recompute from level 0 (`expectedRows`).
 */
async function checkLeague(
  w: World,
  leagueId: string,
  step: Step,
  where: string,
): Promise<boolean> {
  const { core } = w.h;
  const input = { leagueId };
  expect(await core.matches.verify(w.ctx, input), `${where}: (1) matches.verify`).toEqual({
    ok: true,
    value: { leagueId, ok: true, fresh: true, mismatches: [] },
  });

  const rating = must(await core.rating.verify(w.ctx, input), 'rating.verify');
  const watermark = [{ level: 2, kind: 'ratingState', id: leagueId }];
  expect(rating.mismatches, `${where}: (2) rating.verify, fresh: ${rating.fresh}`).toEqual(
    rating.fresh ? [] : watermark,
  );
  if (step.leagueId === leagueId && step.outcome === 'ok') {
    // `rating.refresh` and every match command (refreshed by the composition) leave the league fresh,
    // unless the suite made that refresh lose its race.
    const want = !step.raced && (step.kind === 'refresh' || isMatchCommand(step.kind));
    if (want || step.raced) {
      expect(rating.fresh, `${where}: (2) fresh after the refresh, unless it lost a race`).toBe(
        want,
      );
    }
  }

  const board = must(await core.rating.leaderboard(w.ctx, input), 'rating.leaderboard');
  expect(board.fresh, `${where}: leaderboard and verify agree on staleness`).toBe(rating.fresh);
  expect(ratingRows(board), `${where}: (3) leaderboard equals the full recompute`).toEqual(
    await expectedRows(core, w.ctx, leagueId),
  );
  await checkTournaments(w, leagueId, where);
  return !board.fresh;
}

/** Every tournament of the league: `tournaments.get` equals `projectTournament` over its stored inputs (4b §9). */
async function checkTournaments(w: World, leagueId: string, where: string): Promise<void> {
  const { core } = w.h;
  const list = must(await core.tournaments.list(w.ctx, { leagueId }), 'tournaments.list');
  for (const { id } of list) {
    const view = must(await core.tournaments.get(w.ctx, { tournamentId: id }), 'tournaments.get');
    const oracle = await expectedProjection(w.h.racing.store, id);
    expect(projectedFacts(view), `${where}: tournament ${id} equals its projection`).toEqual(
      oracleFacts(oracle),
    );
  }
}

/**
 * Runs `fn`; an error it throws is rethrown as `Error(where)` with the original as `cause`. A failed check (an
 * `AssertionError`) is rethrown unchanged: every check here names where it ran in its message, and wrapped, its
 * expected/actual diff would only show as a cause.
 */
export async function located<T>(where: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AssertionError') throw cause;
    throw new Error(where, { cause });
  }
}

/**
 * One seed of the invariant suite: `STEPS` random commands on a new store from `makeStore`, with every league
 * checked after every step. A failed check, or an error thrown by a step or its checks, names the seed, the step
 * index and the command.
 */
export async function runInvariantSeed(makeStore: MakeStore, seed: number): Promise<void> {
  const w = await setUpWorld(await openCore(makeStore), seededRandom(`invariants/${seed}`));
  let done = 0;
  let stale = 0;
  const played = new Set<string>();
  for (let i = 0; i < STEPS; i += 1) {
    const drawn = drawCommand(w);
    const at = `seed ${seed}, step ${i} (${drawn.kind} in ${drawn.leagueId})`;
    const step = await located(at, () => runCommand(w, drawn));
    const where = `seed ${seed}, step ${i} (${step.kind} in ${step.leagueId} → ${step.outcome})`;
    expect(['ok', 'skip'], `${where}: a valid command is not rejected`).toContain(step.outcome);
    if (step.outcome === 'ok') {
      done += 1;
      played.add(step.kind);
    }
    stale += await located(where, () => checkLeagues(w, step, where));
  }
  // Guards against a vacuous run: most commands did something, and staleness was exercised.
  expect(done, `seed ${seed}: commands that succeeded`).toBeGreaterThan(STEPS / 2);
  expect(stale, `seed ${seed}: stale projections checked`).toBeGreaterThan(0);
  for (const kind of ['tournamentDraw', 'tournamentLive', 'tournamentCorrect'] as const) {
    expect(played, `seed ${seed}: tournaments were drawn, played and corrected`).toContain(kind);
  }
  // And a linked match was voided: by a void, a confirmed correction that voids, or a cancel with a live match.
  const voided = await w.h.racing.store.read(
    async (tx) =>
      (await tx.all('match')).filter((m) => m.tournament !== null && m.status === 'voided').length,
  );
  expect(voided, `seed ${seed}: linked matches voided`).toBeGreaterThan(0);
  await located(`seed ${seed}: export → import`, () =>
    checkRoundTrip(w, makeStore, `seed ${seed}`),
  );
}

/** Every rebuilt-level query of a league: the leaderboard, rating histories, verifies and tournaments. */
async function rebuiltLevels(w: World, core: World['h']['core'], leagueId: string) {
  const input = { leagueId };
  const members = must(await core.leagues.members(w.ctx, input), 'leagues.members');
  const histories = [];
  for (const m of members) {
    histories.push(await core.rating.playerHistory(w.ctx, { leagueId, playerId: m.player.id }));
  }
  const tournaments = [];
  for (const t of must(await core.tournaments.list(w.ctx, input), 'tournaments.list')) {
    const view = must(await core.tournaments.get(w.ctx, { tournamentId: t.id }), 'tournaments.get');
    tournaments.push(unversioned(view));
  }
  return {
    leaderboard: await core.rating.leaderboard(w.ctx, input),
    histories,
    matches: await core.matches.verify(w.ctx, input),
    rating: await core.rating.verify(w.ctx, input),
    tournaments,
  };
}

/**
 * Spec 4b §9: the export of the world imported into a new store from `makeStore` exports the same level-0
 * records, and after a full refresh of the source every rebuilt level (rating, tournament views) is equal.
 */
async function checkRoundTrip(w: World, makeStore: MakeStore, where: string): Promise<void> {
  const file = must(await w.h.core.data.export(w.ctx, {}), 'data.export');
  const copy = await openCore(makeStore);
  must(await copy.core.data.import(w.ctx, { file, confirmed: true }), 'data.import');
  const again = must(await copy.core.data.export(w.ctx, {}), 'data.export (copy)');
  expect(again.records, `${where}: level 0 round-trips`).toEqual(file.records);
  for (const leagueId of w.leagues) {
    must(await w.h.core.rating.refresh(w.ctx, { leagueId, full: true }), 'rating.refresh');
    const source = await rebuiltLevels(w, w.h.core, leagueId);
    expect(source.rating, `${where}: the source is fresh`).toMatchObject({
      ok: true,
      value: { ok: true, fresh: true },
    });
    expect(
      await rebuiltLevels(w, copy.core, leagueId),
      `${where}: levels 1–2 of ${leagueId}`,
    ).toEqual(source);
  }
}

/** Checks every league after `step`; returns how many projections were stale. */
async function checkLeagues(w: World, step: Step, where: string): Promise<number> {
  let stale = 0;
  for (const leagueId of w.leagues) {
    if (await checkLeague(w, leagueId, step, where)) stale += 1;
  }
  return stale;
}

/**
 * The invariant suite of spec 4a §5.4, extended by spec 4b §9: per seed, `STEPS` random commands
 * (`random-commands.ts`, tournament ones included; domain `seededRandom`) through `createAppCore` on a new store
 * from `makeStore`, with every league and its tournaments checked after every step, and an export → import
 * round trip at the end. Every drawn command is valid by construction, so any rejection fails too. Uses only the
 * `Store` port: runs against every implementation. The default seeds are ones whose run draws, plays live,
 * corrects and voids a linked match (the per-seed guards check it; seed 3 never voided, so 5 replaced it).
 */
export function describeInvariants(
  name: string,
  makeStore: MakeStore,
  seeds: readonly number[] = [1, 2, 5, 42, 1337],
): void {
  describe(`invariants (spec 4a §5.4): ${name}`, () => {
    for (const seed of seeds) {
      it(
        `seed ${seed}: levels 1 and 2 stay right after each of ${STEPS} random commands`,
        () => runInvariantSeed(makeStore, seed),
        SEED_TIMEOUT_MS,
      );
    }
  });
}
