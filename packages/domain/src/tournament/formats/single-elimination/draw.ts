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
 *    placed where its round-1 partner place is free, and that partner becomes the bye.
 * 6. If no tier place qualifies (taken by a separated entry), the entry falls back to any
 *    qualifying free place.
 */
import type { RandomSource } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';

/** Next power of two ≥ `entries`, at least 2 (Reg 3.6.1.1). */
export function bracketSize(entries: number): number {
  let size = 2;
  while (size < entries) size *= 2;
  return size;
}

/** `undefined` = free, `null` = bye. Index p − 1 holds position p. */
type Cells = (EntryId | null | undefined)[];

const partnerOf = (p: number): number => (p % 2 === 1 ? p + 1 : p - 1);
const zoneOf = (p: number, size: number, parts: number): number =>
  Math.floor(((p - 1) * parts) / size);

/** Reg 3.6.2.3 places of the tier holding `rank` (≥ 3). */
function tierPlaces(rank: number, size: number): number[] {
  let parts = 1;
  while (2 * parts < rank) parts *= 2;
  const unit = size / parts;
  return Array.from({ length: parts }, (_, i) => (i % 2 === 0 ? (i + 1) * unit : i * unit + 1));
}

/** Free places with the fewest earlier entries of the key in their half, then quarter. */
function separatedPlaces(free: readonly number[], earlier: readonly number[], size: number) {
  const clash = (p: number, parts: number): number =>
    earlier.filter((q) => zoneOf(q, size, parts) === zoneOf(p, size, parts)).length;
  const fewest = (places: readonly number[], parts: number): number[] => {
    const best = Math.min(...places.map((p) => clash(p, parts)));
    return places.filter((p) => clash(p, parts) === best);
  };
  return fewest(fewest(free, 2), 4);
}

interface Pick {
  rank: number;
  key: string | undefined;
  needsBye: boolean;
}

function candidates(cells: Cells, pick: Pick, placed: ReadonlyMap<string, number[]>): number[] {
  const size = cells.length;
  if (pick.rank === 1) return [1];
  if (pick.rank === 2) return [size];
  const isFree = (p: number): boolean => cells[p - 1] === undefined;
  const fits = (p: number): boolean => isFree(p) && (!pick.needsBye || isFree(partnerOf(p)));
  const all = Array.from({ length: size }, (_, i) => i + 1).filter(fits);
  const earlier = pick.key === undefined ? undefined : placed.get(pick.key);
  if (earlier !== undefined) return separatedPlaces(all, earlier, size);
  const tier = tierPlaces(pick.rank, size).filter(fits);
  return tier.length > 0 ? tier : all;
}

/** First-round draw: seeds by tier, separation by key, byes against the top seeds. */
export function drawBracket(
  entries: readonly SeededEntry[],
  random: RandomSource,
): (EntryId | null)[] {
  const size = bracketSize(entries.length);
  const cells: Cells = Array.from({ length: size }, () => undefined);
  const placed = new Map<string, number[]>();
  let byes = size - entries.length;
  const ordered = [...entries].sort((x, y) => x.seed - y.seed);
  ordered.forEach((entry, i) => {
    const pick: Pick = { rank: i + 1, key: entry.separationKey, needsBye: byes > 0 };
    const options = candidates(cells, pick, placed);
    const p = options[random.nextInt(options.length)] as number;
    cells[p - 1] = entry.entryId;
    if (pick.needsBye) {
      cells[partnerOf(p) - 1] = null;
      byes -= 1;
    }
    if (pick.key !== undefined) placed.set(pick.key, [...(placed.get(pick.key) ?? []), p]);
  });
  return cells.map((c) => c ?? null);
}
