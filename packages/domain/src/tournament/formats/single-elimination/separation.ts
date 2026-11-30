/**
 * Separation by `separationKey` (TR-6, Reg 3.6.3.3) and the bye spread (Reg 3.6.1.2) for the
 * knockout draw. Positions are 1-based; `cells[p − 1]` is `undefined` while place p is free,
 * `null` for a bye.
 */
import type { EntryId } from '../../ids.js';

export type Cells = readonly (EntryId | null | undefined)[];

/** Zone (0-based) of place p when the draw is cut into `parts` equal parts. */
export const zoneOf = (p: number, size: number, parts: number): number =>
  Math.floor(((p - 1) * parts) / size);

/** Places with the fewest earlier entries of the key in their half, then in their quarter. */
export function separatedPlaces(
  places: readonly number[],
  earlier: readonly number[],
  size: number,
): number[] {
  const clash = (p: number, parts: number): number =>
    earlier.filter((q) => zoneOf(q, size, parts) === zoneOf(p, size, parts)).length;
  const fewest = (from: readonly number[], parts: number): number[] => {
    const best = Math.min(...from.map((p) => clash(p, parts)));
    return from.filter((p) => clash(p, parts) === best);
  };
  return fewest(fewest(places, 2), 4);
}

/** Places in the quarters holding the fewest byes so far (byes as evenly as possible). */
export function fewestByes(places: readonly number[], cells: Cells): number[] {
  const size = cells.length;
  const byes = (p: number): number =>
    cells.filter((c, i) => c === null && zoneOf(i + 1, size, 4) === zoneOf(p, size, 4)).length;
  const best = Math.min(...places.map(byes));
  return places.filter((p) => byes(p) === best);
}

/** An entry about to be placed, or one still waiting. */
export interface Placing {
  key: string | undefined;
  needsBye: boolean;
}

/** The draw so far, seen from the entry being placed. */
export interface DrawState {
  cells: Cells;
  /** Places taken per key. */
  placed: ReadonlyMap<string, readonly number[]>;
  /** Entries after the current one, in rank order. */
  later: readonly Placing[];
}

/**
 * Look-ahead for the half rule: a key with t entries in all is balanced when each half holds at
 * least floor(t / 2) of them, so each half must still take `floor(t / 2) − held there` of the
 * key's unplaced entries (for a key in one half with one entry to come: that entry, in the other
 * half; for a key not placed yet with two entries: one per half). Taking a place in half `h` (and
 * its bye) is kept when those demands, summed over keys, fit each half's free places. A demanded
 * entry counts 2 places when it is owed a bye; a half is charged the key's cheapest waiting
 * entries (those without a bye first), since the bye holders can go to the other half. The
 * result depends only on the half of the place, so it is computed per half.
 *
 * This is a counting bound, not an exact search: with byes and keys of 3+ entries it can miss a
 * balanced draw that exists (see draw.ts).
 */
export function keepsHalf(draw: DrawState, h: number, pick: Placing): boolean {
  const { cells, placed, later } = draw;
  const size = cells.length;
  const half = (q: number): number => zoneOf(q, size, 2);
  const taken = pick.needsBye ? 2 : 1;
  const free = (x: number): number =>
    cells.filter((c, i) => c === undefined && half(i + 1) === x).length - (x === h ? taken : 0);
  const keys = new Set(later.flatMap((e) => (e.key === undefined ? [] : [e.key])));
  const cost = (e: Placing): number => (e.needsBye ? 2 : 1);
  const demand = (x: number): number =>
    [...keys].reduce((sum, key) => {
      const held = (placed.get(key) ?? []).map(half);
      if (key === pick.key) held.push(h);
      const waiting = later.filter((e) => e.key === key).sort((u, v) => cost(u) - cost(v));
      const there = held.filter((y) => y === x).length;
      const need = Math.max(0, Math.floor((held.length + waiting.length) / 2) - there);
      return sum + waiting.slice(0, need).reduce((n, e) => n + cost(e), 0);
    }, 0);
  return [0, 1].every((x) => demand(x) <= free(x));
}
