import type { LiveMatchState } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import type { GameScore } from '@edgepong/domain/scoring';
import { useState } from 'react';

/** What the court last showed: how many finished games were acknowledged, who was on the left, the swap count. */
interface Seen {
  readonly games: number;
  readonly left: Side;
  readonly swapKey: number;
}

export interface GameEnd {
  readonly score: GameScore;
  readonly winner: Side;
  /** The ends change with "Next game". */
  readonly changeEnds: boolean;
}

export interface Ends {
  /** The side shown on the left: the state's left end, except while a finished game is shown (the old ends). */
  readonly left: Side;
  /** Grows by one each time the shown ends change: the Court slides its halves past each other. */
  readonly swapKey: number;
  /** The game that just ended, shown over the court until `next()`; null otherwise. */
  readonly ended: GameEnd | null;
  readonly next: () => void;
}

/**
 * The game-end pause and the change of ends (spec §7.1). A game that ends with a point is shown over the court
 * with the ends as they were; `next()` acknowledges it, and the court then takes the state's ends (the halves
 * slide). A change of ends inside a game (the deciding game) slides at once. With `quiet` (an edit form batch)
 * games are acknowledged without the pause; an undo below the acknowledged games forgets them. The client only
 * follows the folded state: which games ended and where the ends are is the core's answer.
 */
export function useEnds(state: LiveMatchState, quiet: boolean): Ends {
  const count = state.games.length;
  const [seen, setSeen] = useState<Seen>(() => ({
    games: count,
    left: state.leftEnd,
    swapKey: 0,
  }));
  let now = seen;
  if (count < now.games || (quiet && count > now.games)) now = { ...now, games: count };
  const pausing = count > now.games;
  if (!pausing && state.leftEnd !== now.left) {
    now = { ...now, left: state.leftEnd, swapKey: now.swapKey + 1 };
  }
  // Derived from the state during render (React's "adjust state when a prop changes"): settles in one pass.
  if (now !== seen) setSeen(now);

  const last = state.games[count - 1];
  const ended: GameEnd | null =
    pausing && last !== undefined
      ? {
          score: last,
          winner: last[0] > last[1] ? 'A' : 'B',
          changeEnds: state.leftEnd !== now.left,
        }
      : null;
  return {
    left: now.left,
    swapKey: now.swapKey,
    ended,
    next: () => setSeen((s) => ({ ...s, games: count })),
  };
}
