import { seededRandom } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { must, openCore, type MakeStore } from './journey-harness.js';
import {
  drawCommand,
  isMatchCommand,
  runCommand,
  setUpWorld,
  type Step,
  type World,
} from './random-commands.js';
import { expectedRows, ratingRows } from './rating-oracle.js';

/** Commands per seed. */
const STEPS = 200;

/**
 * The time budget of one seed. A seed runs well within vitest's default 5 s alone, but took longer than that
 * while every package's tests ran at once; 60 s leaves room on a slow machine without hiding a hang.
 */
const SEED_TIMEOUT_MS = 60_000;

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
  return !board.fresh;
}

/** Runs `fn`; an error it throws is rethrown as `Error(where)` with the original as `cause`. */
export async function located<T>(where: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (cause) {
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
  for (let i = 0; i < STEPS; i += 1) {
    const drawn = drawCommand(w);
    const at = `seed ${seed}, step ${i} (${drawn.kind} in ${drawn.leagueId})`;
    const step = await located(at, () => runCommand(w, drawn));
    const where = `seed ${seed}, step ${i} (${step.kind} in ${step.leagueId} → ${step.outcome})`;
    expect(['ok', 'skip'], `${where}: a valid command is not rejected`).toContain(step.outcome);
    if (step.outcome === 'ok') done += 1;
    stale += await located(where, () => checkLeagues(w, step, where));
  }
  // Guards against a vacuous run: most commands did something, and staleness was exercised.
  expect(done, `seed ${seed}: commands that succeeded`).toBeGreaterThan(STEPS / 2);
  expect(stale, `seed ${seed}: stale projections checked`).toBeGreaterThan(0);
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
 * The invariant suite of spec 4a §5.4: per seed, `STEPS` random commands (`random-commands.ts`, domain
 * `seededRandom`) through `createAppCore` on a new store from `makeStore`, with every league checked after
 * every step. Every drawn command is valid by construction, so any rejection fails too. Uses only the `Store`
 * port: runs against every implementation.
 */
export function describeInvariants(
  name: string,
  makeStore: MakeStore,
  seeds: readonly number[] = [1, 2, 3, 42, 1337],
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
