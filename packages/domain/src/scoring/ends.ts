import { other, type Side } from '../shared/side.js';

/** Left end for the game: swapped each game, once in the decider, and per manual toggle. */
export function deriveLeftEnd(input: {
  readonly initialLeft: Side;
  readonly gameIndex: number;
  readonly decidingSwapDone: boolean;
  readonly manualFlips: number;
}): Side {
  const flips = input.gameIndex + (input.decidingSwapDone ? 1 : 0) + input.manualFlips;
  return flips % 2 === 0 ? input.initialLeft : other(input.initialLeft);
}
