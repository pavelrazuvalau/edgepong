/**
 * Knockout draw (spec §4.5, ITTF Reg 3.6.1–3.6.3). Positions are 1-based; the returned array
 * holds position p at index p − 1, `null` for a bye. The procedure is deterministic for a given
 * `RandomSource`; every "by lot" is one `random.nextInt(candidates)` pick, in this order:
 *
 * 1. `size = bracketSize(n)`, `b = size − n` byes. Entries are processed in seed order; their
 *    rank in that order (1-based) is their seed for the tiers, so gaps in seed numbers are fine.
 * 2. Rank 1 → position 1, rank 2 → position `size` (Reg 3.6.2.3), always, whatever their keys.
 * 3. Ranks 3+ whose `separationKey` is new (or absent) are drawn among their tier's free places:
 *    3–4 bottom of the first half / top of the second; 5–8 bottom of odd / top of even quarters;
 *    9–16 the same for eighths; 17–32 for sixteenths; the pattern continues for larger draws, so
 *    every entry has a tier place (ITTF names tiers up to 32 seeds).
 * 4. Separation overrides the tiers (TR-6, Reg 3.6.3.3): a rank-3+ entry whose key is already
 *    placed is drawn among all free places, keeping those with the fewest earlier entries of
 *    the key in their half, then in their quarter — so the 2nd of a key lands in the other half,
 *    the 3rd and 4th in quarters the first two do not hold, as far as possible.
 * 5. Byes go against ranks 1..b in rank order (Reg 3.6.1.2): while byes remain, an entry is only
 *    placed where its round-1 partner place is free, and that partner becomes the bye. Among its
 *    candidate places, a bye holder keeps those in the quarters with the fewest byes so far
 *    (byes as evenly as possible). This also steers keyless draws: when a tier has more places
 *    than bye holders (e.g. 20 entries in a 32-draw, seeds 9–12 on the eighth places), the byes
 *    end up evenly per quarter instead of wherever the lot puts them.
 * 6. Look-ahead (`keepsHalf`): before every pick, places that would leave a half too few free
 *    places for the later entries that must go there to keep every key balanced between the
 *    halves are dropped — so the half rule holds whenever these counts allow it.
 *    Accepted residual: the look-ahead is a counting bound, not an exact search. With byes and
 *    arbitrary keys of 3+ entries, a key can still end up unbalanced although a balanced draw
 *    exists (about 1% of random-key draws with byes, some of them without any balanced draw
 *    once seeds 1–2 and their byes are fixed). Group pipelines (winners, then
 *    runners-up, keyed by group) are covered by tests for 2–32 groups.
 * 7. If no tier place qualifies (taken, or dropped by the look-ahead), the entry is drawn among
 *    all qualifying free places; if the look-ahead leaves nothing, it is ignored for that pick.
 *    The quarter rule stays best-effort.
 *
 * Precondition: `entries` are validated by the caller (distinct ids and seeds) —
 * `singleElimination.initialize` does that; `drawBracket` does not check again.
 */

import type { RandomSource } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import {
  fewestByes,
  keepsHalf,
  zoneOf,
  separatedPlaces,
  type DrawState,
  type Placing,
} from './separation.js';

/** Next power of two ≥ `entries`, at least 2 (Reg 3.6.1.1). */
export function bracketSize(entries: number): number {
  let size = 2;
  while (size < entries) size *= 2;
  return size;
}

const partnerOf = (p: number): number => (p % 2 === 1 ? p + 1 : p - 1);

/** Reg 3.6.2.3 places of the tier holding `rank` (≥ 3). */
function tierPlaces(rank: number, size: number): number[] {
  let parts = 1;
  while (2 * parts < rank) parts *= 2;
  const unit = size / parts;
  return Array.from({ length: parts }, (_, i) => (i % 2 === 0 ? (i + 1) * unit : i * unit + 1));
}

interface Pick extends Placing {
  entryId: EntryId;
  rank: number;
}

const nonEmpty = (...lists: (readonly number[])[]): readonly number[] =>
  lists.find((l) => l.length > 0) ?? [];

function candidates(draw: DrawState, pick: Pick): readonly number[] {
  const { cells, placed } = draw;
  const size = cells.length;
  if (pick.rank === 1) return [1];
  if (pick.rank === 2) return [size];
  const isFree = (p: number): boolean => cells[p - 1] === undefined;
  const fits = (p: number): boolean => isFree(p) && (!pick.needsBye || isFree(partnerOf(p)));
  const keeps = [keepsHalf(draw, 0, pick), keepsHalf(draw, 1, pick)];
  const ahead = (ps: readonly number[]): number[] =>
    ps.filter((p) => keeps[zoneOf(p, size, 2)] === true);
  const all = Array.from({ length: size }, (_, i) => i + 1).filter(fits);
  const earlier = pick.key === undefined ? undefined : placed.get(pick.key);
  const tier = tierPlaces(pick.rank, size).filter(fits);
  const places =
    earlier !== undefined
      ? separatedPlaces(nonEmpty(ahead(all), all), earlier, size)
      : nonEmpty(ahead(tier), ahead(all), tier, all);
  return pick.needsBye ? fewestByes(places, cells) : places;
}

/** First-round draw: seeds by tier, separation by key, byes against the top seeds. */
export function drawBracket(
  entries: readonly SeededEntry[],
  random: RandomSource,
): (EntryId | null)[] {
  const size = bracketSize(entries.length);
  const cells: (EntryId | null | undefined)[] = Array.from({ length: size }, () => undefined);
  const placed = new Map<string, number[]>();
  const byes = size - entries.length;
  const picks = [...entries]
    .sort((x, y) => x.seed - y.seed)
    .map((e, i): Pick => ({
      entryId: e.entryId,
      rank: i + 1,
      key: e.separationKey,
      needsBye: i < byes,
    }));
  picks.forEach((pick, i) => {
    const options = candidates({ cells, placed, later: picks.slice(i + 1) }, pick);
    const p = options[random.nextInt(options.length)] as number;
    cells[p - 1] = pick.entryId;
    if (pick.needsBye) cells[partnerOf(p) - 1] = null;
    if (pick.key !== undefined) placed.set(pick.key, [...(placed.get(pick.key) ?? []), p]);
  });
  return cells.map((c) => c ?? null);
}
