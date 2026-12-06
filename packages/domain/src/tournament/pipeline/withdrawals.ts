/**
 * Derived walkovers for withdrawn entries (TR-10; spec 2026-12-05 §5.4). A withdrawn entry plays
 * no more match: each of its pending fixtures (format-ready, both sides filled) without a given
 * result and without a live match (`occupied`) becomes a walkover for the other side. A walkover can make the next fixture pending (a
 * knockout round, a group's slots), so the derivation repeats until a pass adds none. Pure.
 */
import { ok, type Result } from '../../shared/result.js';
import type { Side } from '../../shared/side.js';
import type { Fixture, FixtureResult, SeededEntry, TournamentError } from '../format.js';
import type { EntryId, FixtureId } from '../ids.js';
import { projectFixture, type StageRun } from './advancement.js';
import { applyToRuns } from './apply.js';

export interface Withdrawal {
  readonly entryId: EntryId;
  /** When the entry withdrew (epoch ms). Of two withdrawn sides, the later one wins. */
  readonly at: number;
}

/** What the derivation needs besides the runs. */
export interface WithdrawalRules {
  /** `at` of each withdrawn real entry; an entry listed more than once keeps its latest `at`. */
  readonly withdrawnAt: ReadonlyMap<EntryId, number>;
  /** Seeds of the first stage's entries; a later stage's entries are slots with their own seed. */
  readonly seeds: ReadonlyMap<EntryId, number>;
  /** Fixtures with a given result, applied or still to come: never derived. */
  readonly given: ReadonlySet<FixtureId>;
  /** Fixtures with a live match and no result yet (spec §5.4): never derived, they stay pending. */
  readonly occupied: ReadonlySet<FixtureId>;
}

export const withdrawalRules = (
  withdrawn: readonly Withdrawal[],
  entries: readonly SeededEntry[],
  given: Iterable<FixtureId>,
  occupied: Iterable<FixtureId>,
): WithdrawalRules => ({
  withdrawnAt: withdrawn.reduce(
    (latest, w) => latest.set(w.entryId, Math.max(w.at, latest.get(w.entryId) ?? w.at)),
    new Map<EntryId, number>(),
  ),
  seeds: new Map(entries.map((e) => [e.entryId, e.seed])),
  given: new Set(given),
  occupied: new Set(occupied),
});

export interface Derivation {
  readonly runs: StageRun[];
  /** The fixtures that got a derived walkover, in the order they got it. */
  readonly derived: readonly FixtureId[];
}

/**
 * Applies every walkover now due, pass after pass, until a pass adds none. Within a pass the
 * order is stage, round, fixture id. A walkover goes through `applyToRuns` like a given result,
 * so the format tallies it (round-robin: match points 2 / 0); its errors pass through. A tie of
 * two sides out at the same `at` with a side that has no seed throws (`walkoverWinner`).
 */
export function deriveWithdrawals(
  runs: StageRun[],
  rules: WithdrawalRules,
): Result<Derivation, TournamentError> {
  let current = runs;
  const derived: FixtureId[] = [];
  for (let due = dueWalkovers(current, rules); due.length > 0; due = dueWalkovers(current, rules)) {
    for (const walkover of due) {
      const next = applyToRuns(current, walkover);
      if (!next.ok) return next;
      current = next.value;
      derived.push(walkover.fixtureId);
    }
  }
  return ok({ runs: current, derived });
}

const byRoundThenId = (x: Fixture, y: Fixture): number =>
  x.round - y.round || (x.id < y.id ? -1 : 1);

function dueWalkovers(runs: readonly StageRun[], rules: WithdrawalRules): FixtureResult[] {
  if (rules.withdrawnAt.size === 0) return [];
  return runs.flatMap((run, k) =>
    [...run.stage.format.pendingFixtures(run.state)].sort(byRoundThenId).flatMap((f) => {
      const decided = rules.given.has(f.id) || rules.occupied.has(f.id);
      const winner = decided ? undefined : walkoverWinner(runs, k, f, rules);
      return winner === undefined
        ? []
        : [{ fixtureId: f.id, outcome: { kind: 'walkover', winner } }];
    }),
  );
}

/**
 * The winner of the walkover due on stage k's fixture `f`, or `undefined` when none is: a side
 * is not filled yet, or neither side has withdrawn. Both withdrawn → the later `at`; the same
 * `at` → the better (lower) seed in the stage. Every side of a ready fixture has a seed (a first
 * stage's entry or a slot), so a missing one is a broken invariant and throws.
 */
function walkoverWinner(
  runs: readonly StageRun[],
  k: number,
  f: Fixture,
  rules: WithdrawalRules,
): Side | undefined {
  const { a, b, status } = projectFixture(runs, k, f);
  if (status !== 'ready' || a === null || b === null) return undefined;
  const atA = rules.withdrawnAt.get(a);
  const atB = rules.withdrawnAt.get(b);
  if (atA === undefined && atB === undefined) return undefined;
  if (atA === undefined) return 'A';
  if (atB === undefined) return 'B';
  if (atA !== atB) return atA > atB ? 'A' : 'B';
  const run = runs[k];
  const seed = (id: EntryId | null): number => {
    const known = id === null ? undefined : (run?.slots.get(id)?.seed ?? rules.seeds.get(id));
    if (known === undefined) {
      throw new Error(`deriveWithdrawals: no seed for entry ${String(id)} on fixture ${f.id}`);
    }
    return known;
  };
  return seed(f.a) < seed(f.b) ? 'A' : 'B';
}
