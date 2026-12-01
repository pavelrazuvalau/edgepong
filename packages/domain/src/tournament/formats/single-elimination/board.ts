/**
 * The knockout draw while it is being made (see draw.ts): which place holds which pick, plus the
 * running counts the separation and bye rules read — kept incrementally so that the search can
 * place and take back a pick in time proportional to the number of zone levels.
 *
 * Places are 1-based. A zone of level d is one of the 2^d equal parts of the draw (level 1 =
 * halves, 2 = quarters, …).
 */
import { placeTiers, tierParts } from './seeded-places.js';

/** An entry to place, in seed order (`index` = rank − 1). */
export interface Pick {
  index: number;
  /** Index of its separation key in `Board.keyTotals`, if it has one. */
  key: number | undefined;
  /** 1-based position of this pick among the entries of its key (1 for keyless picks). */
  nth: number;
  needsBye: boolean;
}

export const FREE = -2;
export const BYE = -1;

export interface Board {
  size: number;
  /** log2(size). */
  depth: number;
  /** Pick index per place (`cells[p − 1]`), FREE or BYE. */
  cells: number[];
  /** Every pick, in rank order. */
  picks: readonly Pick[];
  /** Separation key index per pick index (undefined: keyless), for the first-round rule. */
  keyOf: readonly (number | undefined)[];
  /** Entries per key in the whole draw. */
  keyTotals: readonly number[];
  /** Picks placed per key. */
  keyPlaced: number[];
  /** Bye holders per key (always its first entries: holders are ranks 1..b). */
  keyHolders: readonly number[];
  /** Keyless entries in all, those of them holding a bye, and those placed. */
  keyless: { total: number; holders: number; placed: number };
  /** Keyless picks with their tier places (empty for ranks 1 and 2), in rank order. */
  loose: readonly LoosePick[];
  /** The first pick of each key, with its tier places. */
  keyFirst: readonly LoosePick[];
  /** Picks placed so far (they are placed in rank order). */
  placed: number;
  /** The tier (`parts`, seeded-places.ts) of each place, by place − 1. */
  tierOf: readonly number[];
  /** Placed picks that moved to the next tier for separation (tiers.ts). */
  moves: number;
  /** Bumped by every `place` / `unplace`, so derived values can be cached per state. */
  version: number;
  /** Keyless picks still to come grouped by quarters (loose.ts), for board `version`. */
  looseCache: { version: number; groups: [LooseGroup[], LooseGroup[]] } | undefined;
  /** keyZones[k][d − 1][z]: entries of key k in zone z of level d (levels 1..keyDepth). */
  keyZones: number[][][];
  keyDepth: number;
  byes: number;
  byesPlaced: number;
  /** byeZones[d − 1][z]: byes in zone z of level d (levels 1..byeDepth). */
  byeZones: number[][];
  byeDepth: number;
  /** freeZones[d − 1][z]: free places in zone z of level d (levels 1..keyDepth). */
  freeZones: number[][];
  /** freePairs[d − 1][z]: round-1 pairs with both places free in zone z (levels 1..depth − 1). */
  freePairs: number[][];
}

export const zoneOf = (p: number, size: number, d: number): number =>
  Math.floor(((p - 1) * 2 ** d) / size);

export const partnerOf = (p: number): number => (p % 2 === 1 ? p + 1 : p - 1);

const levels = (count: number, fill: (zones: number) => number): number[][] =>
  Array.from({ length: count }, (_, i) =>
    Array.from({ length: 2 ** (i + 1) }, () => fill(2 ** (i + 1))),
  );

/** Keyless picks still to come that can end in the same quarters. */
export interface LooseGroup {
  amount: number;
  quarters: readonly number[];
}

export interface LoosePick {
  index: number;
  needsBye: boolean;
  tier: readonly number[];
}

/** Entries per key and keyless, and how many of them hold a bye. */
export interface Census {
  /** Every pick, in rank order. */
  picks: readonly Pick[];
  loose: readonly LoosePick[];
  keyFirst: readonly LoosePick[];
  keyTotals: readonly number[];
  keyHolders: readonly number[];
  keyless: number;
  keylessHolders: number;
}

export function createBoard(size: number, census: Census, byes: number): Board {
  const { keyTotals } = census;
  const depth = Math.round(Math.log2(size));
  const keyDepth = Math.min(2, depth);
  const byeDepth = Math.max(0, depth - 2);
  return {
    size,
    depth,
    cells: Array.from({ length: size }, () => FREE),
    picks: census.picks,
    keyOf: census.picks.map((p) => p.key),
    keyTotals,
    keyPlaced: keyTotals.map(() => 0),
    keyHolders: census.keyHolders,
    keyless: { total: census.keyless, holders: census.keylessHolders, placed: 0 },
    loose: census.loose,
    keyFirst: census.keyFirst,
    placed: 0,
    tierOf: placeTiers(size),
    moves: 0,
    version: 0,
    looseCache: undefined,
    keyZones: keyTotals.map(() => levels(keyDepth, () => 0)),
    keyDepth,
    byes,
    byesPlaced: 0,
    byeZones: levels(byeDepth, () => 0),
    byeDepth,
    freeZones: levels(keyDepth, (zones) => size / zones),
    freePairs: levels(Math.max(0, depth - 1), (zones) => size / zones / 2),
  };
}

export const isFree = (board: Board, p: number): boolean => board.cells[p - 1] === FREE;

/** Adds `delta` to `table[d − 1][zone of p]` for every level 1..count. */
function bump(table: number[][], board: Board, p: number, delta: number): void {
  table.forEach((row, i) => {
    row[zoneOf(p, board.size, i + 1)] = (row[zoneOf(p, board.size, i + 1)] as number) + delta;
  });
}

/** A pick on a place of a later tier than its own has moved (only rank 3+ can). */
const moved = (board: Board, pick: Pick, p: number): boolean =>
  (board.tierOf[p - 1] as number) > tierParts(pick.index + 1);

/** Puts `pick` on place p (and the bye on its partner place when the pick needs one). */
export function place(board: Board, pick: Pick, p: number): void {
  const partner = partnerOf(p);
  if (moved(board, pick, p)) board.moves += 1;
  if (isFree(board, partner)) bump(board.freePairs, board, p, -1);
  board.cells[p - 1] = pick.index;
  board.placed += 1;
  board.version += 1;
  bump(board.freeZones, board, p, -1);
  if (pick.needsBye) {
    board.cells[partner - 1] = BYE;
    bump(board.freeZones, board, partner, -1);
    bump(board.byeZones, board, partner, 1);
    board.byesPlaced += 1;
  }
  if (pick.key !== undefined) {
    board.keyPlaced[pick.key] = (board.keyPlaced[pick.key] as number) + 1;
    bump(board.keyZones[pick.key] as number[][], board, p, 1);
  } else board.keyless.placed += 1;
}

/** Exactly undoes `place(board, pick, p)`. */
export function unplace(board: Board, pick: Pick, p: number): void {
  const partner = partnerOf(p);
  if (moved(board, pick, p)) board.moves -= 1;
  if (pick.key !== undefined) {
    board.keyPlaced[pick.key] = (board.keyPlaced[pick.key] as number) - 1;
    bump(board.keyZones[pick.key] as number[][], board, p, -1);
  } else board.keyless.placed -= 1;
  if (pick.needsBye) {
    board.cells[partner - 1] = FREE;
    bump(board.freeZones, board, partner, 1);
    bump(board.byeZones, board, partner, -1);
    board.byesPlaced -= 1;
  }
  board.cells[p - 1] = FREE;
  board.placed -= 1;
  board.version += 1;
  bump(board.freeZones, board, p, 1);
  if (isFree(board, partner)) bump(board.freePairs, board, p, 1);
}
