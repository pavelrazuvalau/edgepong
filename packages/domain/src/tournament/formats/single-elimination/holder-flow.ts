/**
 * Flow check for the bye holders still to be placed (see lookahead.ts): each needs a free pair,
 * its key may only take as many more places per half / quarter as separation leaves, and every
 * zone must end with its share of byes. One flow: holders → their key's halves and quarters
 * (capacity = room left) → the quarter → its eighths, … → back up to halves → total (bounds =
 * bye shares, free pairs; optionally a fixed number per quarter).
 */
import type { ActiveRules, Ends, Look } from './active.js';
import type { Board } from './board.js';
import { addEdge, addNode, createNetwork, feasible, type Bounds } from './flow.js';
import { addKeySpans, addLoose } from './key-room.js';

const at = (table: number[][], d: number, z: number): number =>
  (table[d - 1] as number[])[z] as number;

/** Bounds on the holders still to come in zone (d, z): bye share left, free pairs. */
export function zoneBounds(board: Board, active: ActiveRules, d: number, z: number): Bounds {
  const pairs = at(board.freePairs, d, z);
  if (!active.byes.includes(d)) return [0, pairs];
  const share = board.byes / 2 ** d;
  const held = at(board.byeZones, d, z);
  return [Math.max(0, Math.floor(share) - held), Math.min(pairs, Math.ceil(share) - held)];
}

/** Bounds on the holders still to come in quarter q. */
export const quarterHolders = (board: Board, active: ActiveRules, q: number): Bounds =>
  zoneBounds(board, active, 2, q);

/** `bounds` narrowed to exactly `fixed` when given. */
const narrow = ([low, high]: Bounds, fixed: number | undefined): Bounds =>
  fixed === undefined ? [low, high] : [Math.max(low, fixed), Math.min(high, fixed)];

/** The zone tree below zone (d − 1, ⌊z / 2⌋) down to the finest bye level; flow ends in `out`. */
function below(look: Look, from: number, out: number, [d, z]: [number, number]): void {
  const { net, board, active } = look;
  if (d > board.byeDepth) {
    addEdge(net, from, out, [0, Infinity]);
    return;
  }
  for (const child of [2 * z, 2 * z + 1]) {
    const node = addNode(net);
    addEdge(net, from, node, zoneBounds(board, active, d, child));
    below(look, node, out, [d + 1, child]);
  }
}

/** Entry nodes of the four quarters, wired up to the sink through the zone bounds. */
function zoneTree(look: Look, sink: number, totals?: readonly number[]): number[] {
  const { net, board, active } = look;
  const root = addNode(net);
  const left = board.byes - board.byesPlaced;
  addEdge(net, root, sink, [left, left]);
  const quarters: number[] = [];
  for (let h = 0; h < 2; h += 1) {
    const half = addNode(net);
    addEdge(net, half, root, zoneBounds(board, active, 1, h));
    for (const q of [2 * h, 2 * h + 1]) {
      const entry = addNode(net);
      const out = addNode(net);
      addEdge(net, out, half, narrow(zoneBounds(board, active, 2, q), totals?.[q]));
      below(look, entry, out, [3, q]);
      quarters.push(entry);
    }
  }
  return quarters;
}

/** Can the remaining holders be placed (with `totals[q]` of them in quarter q, if given)? */
export function holdersFit(board: Board, active: ActiveRules, totals?: readonly number[]): boolean {
  const look: Look = { net: createNetwork(), board, active };
  const source = addNode(look.net);
  const sink = addNode(look.net);
  const ends: Ends = { source, quarters: zoneTree(look, sink, totals) };
  const spans = board.keyTotals.map((_, k) => ({
    key: k,
    from: board.keyPlaced[k] as number,
    to: board.keyHolders[k] as number,
  }));
  addKeySpans(look, spans, ends);
  addLoose(look, true, ends);
  return feasible(look.net, source, sink);
}
