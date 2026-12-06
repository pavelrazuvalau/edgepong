/**
 * Automatic event disqualification (TR-12; ITTF Reg 3.5.2.9 / 3.5.2.11; spec 2026-12-06). An entry
 * that loses two given matches of the tournament by disqualification is out of the event from the
 * end of the second one: the pipeline treats it as withdrawn from then on (withdrawals.ts) and
 * flags its standing rows; its results stand and no rank moves. Pure.
 */
import { ok, type Result } from '../../shared/result.js';
import type { FixtureResult } from '../format.js';
import type { EntryId } from '../ids.js';
import type { StageRun } from './advancement.js';
import { projectedFixture } from './apply.js';
import type { Withdrawal, WithdrawalRules } from './withdrawals.js';

/** A result given for a fixture (a kept match), with the time the match reached its outcome. */
export interface GivenResult extends FixtureResult {
  /** Epoch ms; orders "out" times (event disqualification vs. withdrawal, spec 2026-12-05 §11.2). */
  readonly at: number;
}

/**
 * The event-disqualified entries among `results` applied to `runs`: every entry that lost at
 * least two of them with outcome kind `disqualified` (the loser is the projected side opposite
 * `outcome.winner`), out at the `at` of its second such result in time order. A result whose
 * fixture or loser the runs do not know is not counted. Entries in order of their first such loss.
 */
export function eventDisqualifications(
  runs: readonly StageRun[],
  results: readonly GivenResult[],
): Withdrawal[] {
  const losses = new Map<EntryId, number[]>();
  for (const { fixtureId, outcome, at } of results) {
    if (outcome.kind !== 'disqualified') continue;
    const fixture = projectedFixture(runs, fixtureId);
    const loser = outcome.winner === 'A' ? fixture?.b : fixture?.a;
    if (loser === undefined || loser === null) continue;
    losses.set(loser, [...(losses.get(loser) ?? []), at]);
  }
  return [...losses].flatMap(([entryId, times]) => {
    const second = [...times].sort((x, y) => x - y)[1];
    return second === undefined ? [] : [{ entryId, at: second }];
  });
}

/**
 * One withdrawal per entry out of the event: a manual one at its latest `at` (as
 * `withdrawalRules` keeps a repeated entry), an event disqualification at its `at`, and the
 * earlier of the two when an entry has both. Manual entries first, each in first-seen order.
 */
export function combineWithdrawals(
  manual: readonly Withdrawal[],
  disqualified: readonly Withdrawal[],
): Withdrawal[] {
  const outAt = new Map<EntryId, number>();
  for (const w of manual) outAt.set(w.entryId, Math.max(w.at, outAt.get(w.entryId) ?? w.at));
  for (const d of disqualified) outAt.set(d.entryId, Math.min(d.at, outAt.get(d.entryId) ?? d.at));
  return [...outAt].map(([entryId, at]) => ({ entryId, at }));
}

/**
 * Who is out of the event during one projection pass (TR-12), as `WithdrawalRules` built by
 * `rulesOf`: the manual withdrawals combined (`combineWithdrawals`) with the event
 * disqualifications `known` before the pass (as `untilSettled` settles them) and those
 * `found` among the results applied so far — `known` wins for an entry in both. Only a
 * `disqualified` result changes `found`. Used by both projection modes (project.ts, project-lenient.ts).
 */
export class OutOfEvent {
  private readonly applied: GivenResult[] = [];
  private readonly manual: readonly Withdrawal[];
  private readonly known: readonly Withdrawal[];
  private readonly rulesOf: (withdrawn: readonly Withdrawal[]) => WithdrawalRules;
  private foundSoFar: Withdrawal[] = [];
  private current: WithdrawalRules;

  constructor(
    manual: readonly Withdrawal[],
    known: readonly Withdrawal[],
    rulesOf: (withdrawn: readonly Withdrawal[]) => WithdrawalRules,
  ) {
    this.manual = manual;
    this.known = known;
    this.rulesOf = rulesOf;
    this.current = this.rulesNow();
  }

  /** The event disqualifications among the results applied so far. */
  get found(): readonly Withdrawal[] {
    return this.foundSoFar;
  }

  /** Who is out now, as the derivation's rules. */
  get rules(): WithdrawalRules {
    return this.current;
  }

  /** Records `result`, just applied to `runs`. */
  add(runs: readonly StageRun[], result: GivenResult): void {
    this.applied.push(result);
    if (result.outcome.kind !== 'disqualified') return;
    this.foundSoFar = eventDisqualifications(runs, this.applied);
    this.current = this.rulesNow();
  }

  private rulesNow(): WithdrawalRules {
    const isKnown = new Set(this.known.map((k) => k.entryId));
    const fresh = this.foundSoFar.filter((f) => !isKnown.has(f.entryId));
    return this.rulesOf(combineWithdrawals(this.manual, [...this.known, ...fresh]));
  }
}

const sameOut = (x: readonly Withdrawal[], y: readonly Withdrawal[]): boolean => {
  const atOf = new Map(y.map((w) => [w.entryId, w.at]));
  return x.length === y.length && x.every((w) => atOf.get(w.entryId) === w.at);
};

/** `known` plus `found`, the earlier `at` per entry; `known`'s entries first, in their order. */
const union = (known: readonly Withdrawal[], found: readonly Withdrawal[]): Withdrawal[] => {
  const outAt = new Map(known.map((w) => [w.entryId, w.at]));
  for (const f of found) outAt.set(f.entryId, Math.min(f.at, outAt.get(f.entryId) ?? f.at));
  return [...outAt].map(([entryId, at]) => ({ entryId, at }));
};

/**
 * Runs projection passes until the event disqualifications are settled (TR-12), in two phases.
 *
 * Grow: pass 1 knows none, so a disqualification counts only from the result that makes it; each
 * next pass knows, from the start, every disqualification found so far — the union of what it knew
 * and what the pass before found, the earlier `at` per entry — as a manual withdrawal is known, so a
 * fixture where both sides are out is decided by their real out times (the later one wins, spec
 * 2026-12-05 §11.2) whatever the play order. It ends when a pass adds nothing to what it knew.
 *
 * Shrink: an earlier pass may have found an entry the last one does not (it decided a both-out
 * fixture before knowing one side's out time, so a later stage got other sides and a disqualification
 * loss another loser). Every known entry the pass did not find is dropped and the pass runs again,
 * until it finds every entry it knew. That pass is returned with `found` = what it treated as out:
 * the known entries at their known `at`, plus any it found fresh — every one of them has two
 * disqualification losses in this pass, so flags and derivations agree with it. Without any
 * `disqualified` result one pass is enough.
 *
 * Why it terminates: in the grow phase `known` only grows — an entry once in it stays, its `at` only
 * decreases, and every `at` is one of the given results' times. With E entries and R results there
 * are at most E · R changes, so at most E · R + 1 passes; `limit` is that bound as an assertion:
 * passing it throws (an invariant broken, not an input to tolerate). In the shrink phase `known`
 * loses an entry on every pass but the last, so at most E more passes. An error ends the passes.
 */
export function untilSettled<T extends { readonly found: readonly Withdrawal[] }, E>(
  pass: (known: readonly Withdrawal[]) => Result<T, E>,
  limit: number,
): Result<T, E> {
  const grown = grow(pass, limit);
  if (!grown.ok) return grown;
  let { known, done } = grown.value;
  for (;;) {
    const found = new Set(done.found.map((f) => f.entryId));
    const kept = known.filter((k) => found.has(k.entryId));
    if (kept.length === known.length)
      return ok({ ...done, found: treatedAsOut(known, done.found) });
    known = kept;
    const next = pass(known);
    if (!next.ok) return next;
    done = next.value;
  }
}

/** The grow phase of `untilSettled`: the first pass that adds nothing to what it knew, and that `known`. */
function grow<T extends { readonly found: readonly Withdrawal[] }, E>(
  pass: (known: readonly Withdrawal[]) => Result<T, E>,
  limit: number,
): Result<{ known: readonly Withdrawal[]; done: T }, E> {
  let known: readonly Withdrawal[] = [];
  for (let n = 1; n <= limit; n += 1) {
    const done = pass(known);
    if (!done.ok) return done;
    const next = union(known, done.value.found);
    if (sameOut(next, known)) return ok({ known, done: done.value });
    known = next;
  }
  throw new Error(`untilSettled: not settled after ${limit} passes (known must only grow)`);
}

/** As `OutOfEvent` treats them: the `known` entries at their `at`, then the fresh ones `found`. */
const treatedAsOut = (known: readonly Withdrawal[], found: readonly Withdrawal[]): Withdrawal[] => {
  const isKnown = new Set(known.map((k) => k.entryId));
  return [...known, ...found.filter((f) => !isKnown.has(f.entryId))];
};
