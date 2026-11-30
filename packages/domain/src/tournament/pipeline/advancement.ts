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
 * filled, else `waiting`.
 */
export function projectFixture(runs: readonly StageRun[], k: number, f: Fixture): Fixture {
  const a = f.a === null ? null : realEntry(runs, k, f.a);
  const b = f.b === null ? null : realEntry(runs, k, f.b);
  const known = (f.a === null || a !== null) && (f.b === null || b !== null);
  const opens = f.status === 'ready' || f.status === 'bye';
  return { ...f, a, b, status: opens && !known ? 'waiting' : f.status };
}

/** Standings with real entries; rows whose slot is not filled yet are left out. */
export function realStandings(
  rows: readonly Standing[],
  real: (id: EntryId) => EntryId | null,
): Standing[] {
  return rows.flatMap((s) => {
    const entryId = real(s.entryId);
    return entryId === null ? [] : [{ ...s, entryId }];
  });
}

/**
 * Entries of stage k (not the last) that did not advance, as final-standings rows: ordered by
 * group position, then group order; the group position p is the row's place in its group's
 * standings, and it did not advance when p > `advance.count`. Ranks continue after the
 * `slots` count of stage k + 1 and are joint per position: rank = advanced + (rows at earlier
 * non-advancing positions, all groups) + 1 — fixed by the structure alone. Only rows of complete
 * groups are listed (a group is complete when all its fixtures are done); rows keep their
 * stage stats and `groupId`.
 */
function eliminated(runs: readonly StageRun[], k: number): Standing[] {
  const run = runs[k];
  const advanced = runs[k + 1]?.slots.size ?? 0;
  const count = run?.stage.advance?.count;
  if (run === undefined || count === undefined) return [];
  const { format } = run.stage;
  const fixtures = format.fixtures(run.state);
  const seen = new Map<string, number>();
  const rows = format
    .standings(run.state)
    .map((s) => {
      const position = (seen.get(s.groupId ?? '') ?? 0) + 1;
      seen.set(s.groupId ?? '', position);
      return { s, position };
    })
    .filter(({ position }) => position > count)
    .sort((x, y) => x.position - y.position);
  const complete = (groupId: string | undefined): boolean =>
    fixtures.filter((f) => f.groupId === groupId).every((f) => f.status === 'done');
  const ranked = rows.flatMap(({ s, position }) => {
    if (!complete(s.groupId)) return [];
    const before = rows.filter((r) => r.position < position).length;
    return [{ ...s, rank: advanced + before + 1 }];
  });
  return realStandings(ranked, (id) => realEntry(runs, k, id));
}

/**
 * Final standings (spec §4.5): the last stage's standings, then the non-advancing entries of
 * each earlier stage, latest stage first (`eliminated`). All with real entries.
 */
export function finalStandings(runs: readonly StageRun[]): Standing[] {
  const last = runs.length - 1;
  const run = runs[last];
  if (run === undefined) return [];
  const { format } = run.stage;
  const rows = realStandings(format.standings(run.state), (id) => realEntry(runs, last, id));
  for (let k = last - 1; k >= 0; k -= 1) rows.push(...eliminated(runs, k));
  return rows;
}
