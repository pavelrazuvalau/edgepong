/**
 * Flow check for the entries without a bye still to come (see lookahead.ts): they come after
 * every holder, so they fill exactly the places the holders leave. Each key may only send as many
 * as separation leaves room for per half / quarter: key → its halves → its quarters → quarter
 * (bounds = how many places the quarter will have left for them).
 */
import type { ActiveRules, Look } from './active.js';
import type { Board } from './board.js';
import { addEdge, addNode, createNetwork, feasible, type Bounds } from './flow.js';
import { addKeySpans, addLoose } from './key-room.js';

/** Can the entries without a bye still to come be spread with `bounds[q]` in quarter q? */
export function othersFit(board: Board, active: ActiveRules, bounds: readonly Bounds[]): boolean {
  const look: Look = { net: createNetwork(), board, active };
  const source = addNode(look.net);
  const sink = addNode(look.net);
  const quarters = bounds.map((range) => {
    const node = addNode(look.net);
    addEdge(look.net, node, sink, range);
    return node;
  });
  const spans = board.keyTotals.map((t, k) => ({
    key: k,
    from: Math.max(board.keyPlaced[k] as number, board.keyHolders[k] as number),
    to: t,
  }));
  addKeySpans(look, spans, { source, quarters });
  addLoose(look, false, { source, quarters });
  return feasible(look.net, source, sink);
}
