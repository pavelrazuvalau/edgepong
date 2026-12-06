/**
 * Advancement across stages (spec §4.5 "Slots, not players"). Stage k + 1 is initialized with
 * the slots of stage k as its entries, so its state, fixtures and standings hold slot ids. These
 * helpers map a stage-local id to the real entry — through every earlier stage — restate
 * fixtures and standings with real entries, and rank the entries that did not advance.
 */
import type { Fixture, Slot, Standing } from '../format.js';
import type { EntryId } from '../ids.js';
import type { ValidStage } from './plan.js';

/** A stage with its current state; `slots` are its entries when it is fed by the stage before. */
export interface StageRun {
  readonly stage: ValidStage;
  readonly state: unknown;
  readonly slots: ReadonlyMap<EntryId, Slot>;
}

/**
 * The real entry behind a stage-local id, or `null` while a slot on the way is unfilled.
 * Stage 0 holds real entries; a slot of stage k is resolved by stage k − 1's `advancement`.
 */
export function realEntry(runs: readonly StageRun[], k: number, id: EntryId): EntryId | null {
  const run = runs[k];
  const prev = runs[k - 1];
  const slot = run?.slots.get(id);
  if (prev === undefined || slot === undefined) return id;
  const local = prev.stage.format.advancement?.resolve(prev.state, slot) ?? null;
  return local === null ? null : realEntry(runs, k - 1, local);
}

/**
 * A fixture of stage k with real entries (`null` = unknown) and the projected status: `ready`
 * only when the format says so and both sides are filled; a `bye` only once its lone entry is
 * filled, else `waiting`. A side whose stage-local entry is a slot also gets the slot's `source`
 * as `aSlot` / `bSlot` (filled or not).
 */
export function projectFixture(runs: readonly StageRun[], k: number, f: Fixture): Fixture {
  const a = f.a === null ? null : realEntry(runs, k, f.a);
  const b = f.b === null ? null : realEntry(runs, k, f.b);
  const known = (f.a === null || a !== null) && (f.b === null || b !== null);
  const opens = f.status === 'ready' || f.status === 'bye';
  const status = opens && !known ? 'waiting' : f.status;
  return { ...f, a, b, ...placeholders(runs[k], f), status };
}

/** `aSlot` / `bSlot` for the sides of `f` whose stage-local entry is a slot of `run`. */
function placeholders(
  run: StageRun | undefined,
  f: Fixture,
): Partial<Pick<Fixture, 'aSlot' | 'bSlot'>> {
  const sourceOf = (id: EntryId | null) => (id === null ? undefined : run?.slots.get(id)?.source);
  const aSlot = sourceOf(f.a);
  const bSlot = sourceOf(f.b);
  return {
    ...(aSlot === undefined ? {} : { aSlot: { ...aSlot } }),
    ...(bSlot === undefined ? {} : { bSlot: { ...bSlot } }),
  };
}

/** A standing row of the tournament projection: real entry, plus the event-disqualification flag. */
export interface TournamentStanding extends Standing {
  /**
   * The entry is out of the event by two match disqualifications (TR-12, Reg 3.5.2.11): this
   * place is forfeited. Ranks are computed as without the flag and never shifted. A withdrawal
   * alone never sets it.
   */
  readonly disqualified: boolean;
}

/**
 * Standings with real entries, each flagged when its entry is in `disqualified`; rows whose slot
 * is not filled yet are left out.
 */
export function realStandings(
  rows: readonly Standing[],
  real: (id: EntryId) => EntryId | null,
  disqualified: ReadonlySet<EntryId>,
): TournamentStanding[] {
  return rows.flatMap((s) => {
    const entryId = real(s.entryId);
    return entryId === null ? [] : [{ ...s, entryId, disqualified: disqualified.has(entryId) }];
  });
}

/**
 * Entries of stage k (not the last) that did not advance, as final-standings rows. Everything is
 * derived from stage k + 1's slots, relying on the advancement contract that a slot's
 * `separationKey` names its source group (round-robin: the group id):
 * - a group's cut-off is the number of slots keyed by it; a row at group position p (its place in
 *   its group's standings) did not advance when p is past the cut-off;
 * - a group is decided once `advancement.resolve` fills one of its slots (round-robin: when the
 *   group is complete); only rows of decided groups are listed.
 * Rows are ordered by group position, then by the stage's group order. Ranks continue after the
 * slot count and are joint per position: rank = slots + (non-advancing rows at earlier
 * positions, all groups) + 1 — fixed by the structure alone. Rows keep their stage stats and
 * `groupId`.
 */
function eliminated(
  runs: readonly StageRun[],
  k: number,
  disqualified: ReadonlySet<EntryId>,
): TournamentStanding[] {
  const run = runs[k];
  const slots = [...(runs[k + 1]?.slots.values() ?? [])];
  const advancement = run?.stage.format.advancement;
  if (run === undefined || advancement === undefined) return [];
  const keyed = (groupId: string | undefined): Slot[] =>
    slots.filter((slot) => slot.separationKey === groupId);
  const decided = (groupId: string | undefined): boolean =>
    keyed(groupId).some((slot) => advancement.resolve(run.state, slot) !== null);
  const seen = new Map<string, number>();
  const rows = run.stage.format
    .standings(run.state)
    .map((s) => {
      const position = (seen.get(s.groupId ?? '') ?? 0) + 1;
      seen.set(s.groupId ?? '', position);
      return { s, position };
    })
    .filter(({ s, position }) => position > keyed(s.groupId).length)
    .sort((x, y) => x.position - y.position);
  const ranked = rows.flatMap(({ s, position }) => {
    if (!decided(s.groupId)) return [];
    const before = rows.filter((r) => r.position < position).length;
    return [{ ...s, rank: slots.length + before + 1 }];
  });
  return realStandings(ranked, (id) => realEntry(runs, k, id), disqualified);
}

/**
 * Final standings (spec §4.5): the last stage's standings, then the non-advancing entries of
 * each earlier stage, latest stage first (`eliminated`). All with real entries, flagged when in
 * `disqualified` (TR-12) — ranks stay as computed.
 * - Groups keep the stage's group order (g1, g2, …, g10), not the string order of their ids.
 * - A last stage with several groups (not specified by the spec) yields its standings as they
 *   are: ranks per group, so several entries share rank 1.
 */
export function finalStandings(
  runs: readonly StageRun[],
  disqualified: ReadonlySet<EntryId>,
): TournamentStanding[] {
  const last = runs.length - 1;
  const run = runs[last];
  if (run === undefined) return [];
  const { format } = run.stage;
  const real = (id: EntryId) => realEntry(runs, last, id);
  const rows = realStandings(format.standings(run.state), real, disqualified);
  for (let k = last - 1; k >= 0; k -= 1) rows.push(...eliminated(runs, k, disqualified));
  return rows;
}
