/** What the flow look-ahead (lookahead.ts) works with: the rules kept and the network built. */
import type { Board } from './board.js';
import type { Network } from './flow.js';

/** The relaxable rules a search keeps (draw.ts, rules 4–5). */
export interface ActiveRules {
  /** Separation levels kept (1 = halves, 2 = quarters). */
  separation: readonly number[];
  /** Bye-spread levels kept (1 = halves, 2 = quarters, …). */
  byes: readonly number[];
}

/** A network being built for one look-ahead check. */
export interface Look {
  net: Network;
  board: Board;
  active: ActiveRules;
}

/** Where entries enter (`source`) and the four quarter nodes they flow into. */
export interface Ends {
  source: number;
  quarters: readonly number[];
}
