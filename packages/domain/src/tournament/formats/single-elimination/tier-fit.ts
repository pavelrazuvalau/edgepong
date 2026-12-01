/**
 * Look-ahead for a draw searched without tier moves (draw.ts, rule 2 strict): every entry still
 * to come takes a free place of its own tier, each only in the quarters separation still leaves
 * it (judged from the entries placed so far — a relaxation). So per tier, its entries must fit
 * its free places per quarter and per half:
 *
 * - a tier without bye holders, or with holders only, fills its free places exactly;
 * - in the tier holding both, the holders take what the bye shares (Reg 3.6.1.2) leave after the
 *   holder-only tiers, and the other entries the rest;
 * - the last tier: a holder taking a place in a zone turns its partner place — in the last
 *   tier, same zone — into a bye; every other free place of the last tier takes a last-tier
 *   entry.
 *
 * A necessary condition: the search stays exact, this only cuts dead ends early — chiefly a
 * key's later entries left without a place in the half or quarter they need.
 */
import type { ActiveRules } from './active.js';
import { FREE, zoneOf, type Board } from './board.js';
import { addEdge, addNode, createNetwork, feasible, type Bounds } from './flow.js';
import { zoneBounds } from './holder-flow.js';
import type { Rule } from './search.js';
import { mixedSplitFits } from './tier-split.js';
import { quartersFor } from './quarter-mask.js';
import { tierParts } from './seeded-places.js';

const QUARTERS = [0, 1, 2, 3];

/** Remaining entries of one tier and its free places per quarter. */
interface Tier {
  free: number[];
  holders: number;
  others: number;
  /** Bye holders / other entries per mask of the quarters they may take. */
  holderMasks: Map<number, number>;
  otherMasks: Map<number, number>;
}

/** What the per-tier checks share. */
interface TierLook {
  board: Board;
  active: ActiveRules;
  tiers: ReadonlyMap<number, Tier>;
  /** Holders still to come per zone (`holderZones`). */
  holders: Zones;
}

/** Bounds per quarter, then per half. */
interface Zones {
  quarters: Bounds[];
  halves: Bounds[];
}

const bump = (masks: Map<number, number>, mask: number): void => {
  masks.set(mask, (masks.get(mask) ?? 0) + 1);
};

function tiersOf(board: Board, active: ActiveRules): Map<number, Tier> {
  const tiers = new Map<number, Tier>();
  const tier = (parts: number): Tier => {
    let t = tiers.get(parts);
    if (t === undefined) {
      t = {
        free: [0, 0, 0, 0],
        holders: 0,
        others: 0,
        holderMasks: new Map(),
        otherMasks: new Map(),
      };
      tiers.set(parts, t);
    }
    return t;
  };
  board.cells.forEach((c, i) => {
    if (c !== FREE) return;
    const free = tier(board.tierOf[i] as number).free;
    const q = zoneOf(i + 1, board.size, 2);
    free[q] = (free[q] as number) + 1;
  });
  for (const pick of board.picks.slice(board.placed)) {
    const t = tier(tierParts(pick.index + 1));
    const mask = quartersFor(board, active, pick);
    if (pick.needsBye) {
      t.holders += 1;
      bump(t.holderMasks, mask);
    } else {
      t.others += 1;
      bump(t.otherMasks, mask);
    }
  }
  return tiers;
}

const halvesOf = (quarters: readonly Bounds[]): Bounds[] =>
  [0, 1].map((h): Bounds => {
    const [a, b] = [quarters[2 * h] as Bounds, quarters[2 * h + 1] as Bounds];
    return [a[0] + b[0], a[1] + b[1]];
  });

const exact = (free: readonly number[]): Zones => {
  const quarters = free.map((f): Bounds => [f, f]);
  return { quarters, halves: halvesOf(quarters) };
};

const meet = ([a, b]: Bounds, [c, d]: Bounds): Bounds => [Math.max(a, c), Math.min(b, d)];
/** What is left of n when [lo, hi] of it is taken. */
const less = (n: number, [lo, hi]: Bounds): Bounds => [Math.max(0, n - hi), n - lo];

/** Can entries grouped by quarter mask fill the zones within `zones`? */
function fit(masks: ReadonlyMap<number, number>, zones: Zones): boolean {
  if (masks.size === 0) return true;
  const net = createNetwork();
  const source = addNode(net);
  const sink = addNode(net);
  const halves = zones.halves.map((range) => {
    const node = addNode(net);
    addEdge(net, node, sink, range);
    return node;
  });
  const quarters = zones.quarters.map((range, q) => {
    const node = addNode(net);
    addEdge(net, node, halves[q >> 1] as number, range);
    return node;
  });
  for (const [mask, amount] of masks) {
    const node = addNode(net);
    addEdge(net, source, node, [amount, amount]);
    quarters.forEach((q, i) => {
      if (mask & (1 << i)) addEdge(net, node, q, [0, Infinity]);
    });
  }
  return feasible(net, source, sink);
}

/**
 * Holders still to come in zone (d, z) by the bye shares (and free pairs) of that zone and of
 * every finer bye level within it, summed over its sub-zones.
 */
function byeRange(board: Board, active: ActiveRules, d: number, z: number): Bounds {
  let range = zoneBounds(board, active, d, z);
  for (let e = d + 1; e <= board.byeDepth; e += 1) {
    const span = 2 ** (e - d);
    let [lo, hi] = [0, 0];
    for (let sub = z * span; sub < (z + 1) * span; sub += 1) {
      const [a, b] = zoneBounds(board, active, e, sub);
      lo += a;
      hi += b;
    }
    range = meet(range, [lo, hi]);
  }
  return range;
}

/** Holders still to come per zone: within the bye shares and their tiers' free places. */
function holderZones(board: Board, active: ActiveRules, tiers: ReadonlyMap<number, Tier>): Zones {
  const room = QUARTERS.map((): Bounds => [0, 0]);
  for (const [parts, t] of tiers) {
    if (parts === board.size / 2 || t.holders === 0) continue;
    t.free.forEach((f, q) => {
      const [lo, hi] = room[q] as Bounds;
      room[q] = [lo + Math.max(0, f - t.others), hi + Math.min(f, t.holders)];
    });
  }
  return {
    quarters: room.map((r, q) => meet(r, byeRange(board, active, 2, q))),
    halves: halvesOf(room).map((r, h) => meet(r, byeRange(board, active, 1, h))),
  };
}

/** Free places per quarter of the tiers holding bye holders only (they fill them exactly). */
function holderOnly(board: Board, tiers: ReadonlyMap<number, Tier>): number[] {
  const pure = [0, 0, 0, 0];
  for (const [parts, t] of tiers) {
    if (parts === board.size / 2 || t.holders === 0 || t.others > 0) continue;
    t.free.forEach((f, q) => (pure[q] = (pure[q] as number) + f));
  }
  return pure;
}

/** The mixed tier's holders: all holders less those of holder-only tiers, within its places. */
function mixedHolders(t: Tier, all: Zones, pure: readonly number[]): Zones {
  const places = exact(t.free);
  const quarters = all.quarters.map(([lo, hi], q): Bounds => {
    const p = pure[q] as number;
    return meet([lo - p, hi - p], [0, t.free[q] as number]);
  });
  const halves = all.halves.map(([lo, hi], h): Bounds => {
    const p = (pure[2 * h] as number) + (pure[2 * h + 1] as number);
    return meet([lo - p, hi - p], [0, (places.halves[h] as Bounds)[0]]);
  });
  return { quarters, halves };
}

/**
 * The tier holding both holders and other entries: holders within what the bye shares leave
 * after the holder-only tiers, the others in the rest — then the split check (tier-split.ts).
 */
function mixedFits(look: TierLook, [parts, t]: [number, Tier]): boolean {
  const { board, active, tiers, holders: all } = look;
  const pure = holderOnly(board, tiers);
  const mine = mixedHolders(t, all, pure);
  const places = exact(t.free);
  const rest: Zones = {
    quarters: t.free.map((f, q) => less(f, mine.quarters[q] as Bounds)),
    halves: places.halves.map(([f], h) => less(f, mine.halves[h] as Bounds)),
  };
  if (!fit(t.holderMasks, mine) || !fit(t.otherMasks, rest)) return false;
  const last = tiers.get(board.size / 2);
  return mixedSplitFits(board, active, {
    parts,
    free: t.free,
    holders: mine.quarters,
    holderHalves: mine.halves,
    others: rest.quarters,
    count: t.others,
    // Free last-tier places not facing a free place of a holder tier face placed entries.
    facing: QUARTERS.map((q) => (last?.free[q] ?? 0) - (pure[q] as number) - (t.free[q] as number)),
  });
}

function fits(board: Board, active: ActiveRules): boolean {
  const tiers = tiersOf(board, active);
  const holders = holderZones(board, active, tiers);
  return [...tiers].every(([parts, t]) => {
    const places = exact(t.free);
    if (parts === board.size / 2) {
      return fit(t.otherMasks, {
        quarters: t.free.map((f, q) => less(f, holders.quarters[q] as Bounds)),
        halves: places.halves.map(([f], h) => less(f, holders.halves[h] as Bounds)),
      });
    }
    if (t.holders === 0 || t.others === 0) {
      return fit(t.holderMasks, places) && fit(t.otherMasks, places);
    }
    return mixedFits({ board, active, tiers, holders }, [parts, t]);
  });
}

/** The look-ahead as a search rule; only for draws without tier moves (see draw.ts). */
export function tierFitRule(active: ActiveRules): Rule {
  return {
    allows: () => true,
    open: (board: Board): boolean => board.depth < 3 || fits(board, active),
  };
}
