/**
 * How a key's entries still to come may spread over halves and quarters under separation, as a
 * piece of a flow network (used by the holder and entry flows, see lookahead.ts). The entries
 * nth ∈ (from, to] of key k are cut at the separation checkpoints (separation.ts):
 *
 * - A = entries up to the 2nd: per half at most 1 − held (1st and 2nd split);
 * - A + B = entries up to the 4th: per quarter at most 1 − held (1st–4th split);
 * - all of them: per half and per quarter within the bound of the last checkpoint they reach.
 *
 * - when the span ends the key: per quarter at least floor(t / 4) − held, less the key's
 *   unplaced entries before the span.
 *
 * (The final half bound is applied to A + B and to C separately, a relaxation.)
 *
 * Counts `held` are the key's placed entries. Bounds of a level the search does not keep are
 * open. Exact for the checkpoints a key's entries in (from, to] pass; looser (never stricter)
 * when the key's unplaced entries before `from` are left out.
 */
import type { ActiveRules, Ends, Look } from './active.js';
import type { Board, LoosePick } from './board.js';
import { addEdge, addNode, type Network } from './flow.js';
import { looseGroups, tierQuarters } from './loose.js';
import { checkpoint } from './separation.js';

export interface KeySpan {
  key: number;
  /** Entries nth ∈ (from, to] of the key. */
  from: number;
  to: number;
}

/** Room left in zone (d, z) for key k's first m entries (unbounded if the level is off). */
const roomOf =
  (board: Board, active: ActiveRules, k: number) =>
  (m: number, d: number, z: number): number => {
    if (!active.separation.includes(d)) return Infinity;
    const held = ((board.keyZones[k] as number[][])[d - 1] as number[])[z] as number;
    return Math.max(0, Math.ceil(m / 2 ** d) - held);
  };

/** Entries key k still needs in quarter q to reach floor(t / 4) there (0 if quarters are off). */
function least(board: Board, active: ActiveRules, k: number, q: number): number {
  if (!active.separation.includes(2)) return 0;
  const held = ((board.keyZones[k] as number[][])[1] as number[])[q] as number;
  return Math.max(0, Math.floor((board.keyTotals[k] as number) / 4) - held);
}

const between = (lo: number, hi: number): number => Math.max(0, hi - lo);

/** Everything the flow needs about one span; equal shapes are merged (see `addKeySpans`). */
interface Shape {
  /** Entries in segments A, B, C (A without the key's first entry when that one is `first`). */
  sizes: number[];
  /** Quarters the key's first entry, still to come and drawn on its tier, can end in. */
  first: readonly number[] | undefined;
  /** Per half: room of A, of A + B, of C. */
  halves: [number, number, number][];
  /** Per quarter: room of A + B, of all, and the lower bound of all. */
  quarters: [number, number, number][];
}

function shapeOf(board: Board, active: ActiveRules, span: KeySpan): Shape | undefined {
  const { key: k, from, to } = span;
  if (to <= from) return undefined;
  const t = board.keyTotals[k] as number;
  const [mA, mB] = [checkpoint(t, 1, 1), checkpoint(t, 3, 2)];
  const [halfEnd, quarterEnd] = [checkpoint(t, to, 1), checkpoint(t, to, 2)];
  const unplacedBefore = from - (board.keyPlaced[k] as number);
  const room = roomOf(board, active, k);
  const lead = from === 0 ? tierQuarters(board, board.keyFirst[k] as LoosePick) : undefined;
  const first = lead !== undefined && lead.length < 4 ? lead : undefined;
  return {
    first,
    sizes: [
      between(from, Math.min(to, 2)) - (first === undefined ? 0 : 1),
      between(Math.max(from, 2), Math.min(to, 4)),
      between(Math.max(from, 4), to),
    ],
    halves: [0, 1].map((h): [number, number, number] => [
      room(mA, 1, h),
      room(halfEnd, 1, h),
      room(halfEnd, 1, h),
    ]),
    quarters: [0, 1, 2, 3].map((q): [number, number, number] => [
      room(mB, 2, q),
      room(quarterEnd, 2, q),
      to === t ? Math.max(0, least(board, active, k, q) - unplacedBefore) : 0,
    ]),
  };
}

/** Adds `times` identical spans as one subtree with every amount and bound scaled. */
function addShape(net: Network, shape: Shape, times: number, ends: Ends): void {
  const [a, b, c] = shape.sizes.map((amount) => {
    if (amount === 0) return undefined;
    const node = addNode(net);
    addEdge(net, ends.source, node, [times * amount, times * amount]);
    return node;
  });
  const quarterIn = shape.quarters.map(([, all, low], q) => {
    const node = addNode(net);
    addEdge(net, node, ends.quarters[q] as number, [times * low, times * all]);
    return node;
  });
  if (shape.first !== undefined) {
    // The first entry bypasses the half bounds (it alone cannot break them): a relaxation.
    const node = addNode(net);
    addEdge(net, ends.source, node, [times, times]);
    for (const q of shape.first) addEdge(net, node, quarterIn[q] as number, [0, Infinity]);
  }
  shape.halves.forEach(([roomA, roomEarly, roomLate], h) => {
    const early = addNode(net);
    if (a !== undefined) addEdge(net, a, early, [0, times * roomA]);
    if (b !== undefined) addEdge(net, b, early, [0, Infinity]);
    const earlyHalf = addNode(net);
    addEdge(net, early, earlyHalf, [0, times * roomEarly]);
    const late = addNode(net);
    if (c !== undefined) addEdge(net, c, late, [0, times * roomLate]);
    for (const q of [2 * h, 2 * h + 1]) {
      const [roomAB] = shape.quarters[q] as [number, number, number];
      addEdge(net, earlyHalf, quarterIn[q] as number, [0, times * roomAB]);
      addEdge(net, late, quarterIn[q] as number, [0, Infinity]);
    }
  });
}

/**
 * Adds the spans' entries as flow from `source` into `quarters[q]` (four quarter nodes). Spans
 * of the same shape share one subtree with scaled bounds: a flow for the merged subtree splits
 * evenly into one per span, and flow networks with integer bounds have integer flows whenever
 * they have fractional ones, so merging changes no answer — it only keeps the network small.
 */
export function addKeySpans(look: Look, spans: readonly KeySpan[], ends: Ends): void {
  const { net, board, active } = look;
  const groups = new Map<string, { shape: Shape; times: number }>();
  for (const span of spans) {
    const shape = shapeOf(board, active, span);
    if (shape === undefined) continue;
    const id = JSON.stringify(shape);
    const group = groups.get(id);
    groups.set(id, { shape, times: (group?.times ?? 0) + 1 });
  }
  for (const { shape, times } of groups.values()) addShape(net, shape, times, ends);
}

/** Adds the keyless entries still to come with (`holders`) or without a bye. */
export function addLoose(look: Look, holders: boolean, ends: Ends): void {
  for (const { amount, quarters } of looseGroups(look.board, holders)) {
    const node = addNode(look.net);
    addEdge(look.net, ends.source, node, [amount, amount]);
    for (const q of quarters) addEdge(look.net, node, ends.quarters[q] as number, [0, Infinity]);
  }
}
