/**
 * The tier look-ahead's check of the tier holding both bye holders and other entries (see
 * tier-fit.ts). Its free places are pairs with a free place of the last tier: a holder's pair
 * gets a bye, any other entry's pair a last-tier entry. So for a split o of the other entries
 * over the quarters, in quarter q: the others fill o[q] of the tier's places, the holders the
 * rest, and the last-tier entries o[q] plus the last-tier places facing placed entries. Each
 * split is one flow over the three kinds of entries, in which a key's entries still to come
 * among its first four also take different quarters (a relaxation: such entries may trade
 * kinds within their key). Splits are tried one at a time, at most 64; with more, the check
 * passes (it only cuts dead ends early).
 */
import type { ActiveRules } from './active.js';
import { type Board } from './board.js';
import { addEdge, addNode, createNetwork, feasible, type Bounds, type Network } from './flow.js';
import { quarterSeparated, quartersFor } from './quarter-mask.js';
import { tierParts } from './seeded-places.js';

const MAX_SPLITS = 64;

/** What the check needs about the mixed tier and the last tier. */
export interface Mixed {
  /** The mixed tier (`parts`). */
  parts: number;
  /** Its free places per quarter. */
  free: readonly number[];
  /** Its holders per quarter and per half, and its other entries per quarter (bounds). */
  holders: readonly Bounds[];
  holderHalves: readonly Bounds[];
  others: readonly Bounds[];
  /** Its other entries still to come. */
  count: number;
  /** Last-tier free places facing placed entries, per quarter. */
  facing: readonly number[];
}

type Kind = 0 | 1 | 2; // holder, other, last-tier entry
/** An entry still to come: its kind, quarter mask and key when its key's quarters bind it. */
type Entry = [Kind, number, number | undefined];

/** Per-quarter counts within `bounds` summing to `total`; undefined if more than `max`. */
function splits(bounds: readonly Bounds[], total: number, max: number): number[][] | undefined {
  let out: number[][] = [[]];
  for (const [lo, hi] of bounds) {
    out = out.flatMap((prefix) => {
      const used = prefix.reduce((a, b) => a + b, 0);
      const top = Math.min(hi, total - used);
      return Array.from({ length: Math.max(0, top - lo + 1) }, (_, i) => [...prefix, lo + i]);
    });
    if (out.length > max) return undefined;
  }
  return out.filter((o) => o.reduce((a, b) => a + b, 0) === total);
}

/** The entries still to come of the three kinds: kind, quarter mask, key if coupled. */
function entriesOf(board: Board, active: ActiveRules, parts: number): Entry[] {
  const out: Entry[] = [];
  for (const pick of board.picks.slice(board.placed)) {
    const tier = tierParts(pick.index + 1);
    if (tier !== parts && tier !== board.size / 2) continue;
    const kind: Kind = tier !== parts ? 2 : pick.needsBye ? 0 : 1;
    const key = quarterSeparated(board, active, pick) ? pick.key : undefined;
    out.push([kind, quartersFor(board, active, pick), key]);
  }
  return out;
}

/** One split as a flow: per kind and quarter exactly `totals[kind][q]` entries. */
function splitFits(entries: readonly Entry[], totals: number[][]): boolean {
  const net: Network = createNetwork();
  const source = addNode(net);
  const sink = addNode(net);
  const ends = totals.map((perQuarter) =>
    perQuarter.map((n) => {
      const node = addNode(net);
      addEdge(net, node, sink, [n, n]);
      return node;
    }),
  );
  const keyed = new Map<number, number[]>();
  const keyNodes = (key: number, kinds: ReadonlySet<Kind>): number[] => {
    let nodes = keyed.get(key);
    if (nodes === undefined) {
      nodes = [0, 1, 2, 3].map((q) => {
        const node = addNode(net);
        const gate = addNode(net);
        addEdge(net, node, gate, [0, 1]);
        for (const k of kinds) addEdge(net, gate, (ends[k] as number[])[q] as number, [0, 1]);
        return node;
      });
      keyed.set(key, nodes);
    }
    return nodes;
  };
  const kindsOf = new Map<number, Set<Kind>>();
  for (const [kind, , key] of entries) {
    if (key !== undefined) kindsOf.set(key, (kindsOf.get(key) ?? new Set()).add(kind));
  }
  const groups = new Map<string, number>();
  for (const [kind, mask, key] of entries) {
    const id = key === undefined ? `${kind}/${mask}` : `${kind}/${mask}/${key}`;
    groups.set(id, (groups.get(id) ?? 0) + 1);
  }
  for (const [id, amount] of groups) {
    const [kind, mask, key] = id.split('/').map(Number) as [Kind, number, number | undefined];
    const node = addNode(net);
    addEdge(net, source, node, [amount, amount]);
    const targets =
      key === undefined ? (ends[kind] as number[]) : keyNodes(key, kindsOf.get(key) as Set<Kind>);
    targets.forEach((q, i) => {
      if (mask & (1 << i)) addEdge(net, node, q, [0, Infinity]);
    });
  }
  return feasible(net, source, sink);
}

/** Is there a split of the mixed tier's other entries that every kind can fill? */
export function mixedSplitFits(board: Board, active: ActiveRules, mixed: Mixed): boolean {
  const options = splits(mixed.others, mixed.count, MAX_SPLITS);
  if (options === undefined) return true;
  const entries = entriesOf(board, active, mixed.parts);
  return options.some((o) => {
    const holders = mixed.free.map((f, q) => f - (o[q] as number));
    const inside = (n: number, [lo, hi]: Bounds): boolean => n >= lo && n <= hi;
    const within =
      holders.every((h, q) => inside(h, mixed.holders[q] as Bounds)) &&
      [0, 1].every((h) =>
        inside(
          (holders[2 * h] as number) + (holders[2 * h + 1] as number),
          mixed.holderHalves[h] as Bounds,
        ),
      );
    const last = o.map((n, q) => n + (mixed.facing[q] as number));
    return within && splitFits(entries, [holders, o, last]);
  });
}
