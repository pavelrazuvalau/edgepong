import type { Position } from './summary-facts';

type Point = { readonly x: number; readonly y: number };
type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'width' | 'height'>;

/** The ball's path over the net, in the stage's coordinates (mock-up 08). */
export type ShotPath = {
  /** +1: the shot goes left → right (winner on the left); -1: mirrored. */
  readonly dir: 1 | -1;
  /** Beside the winner's name, on the net side. */
  readonly start: Point;
  /** Over the net, at the middle of the stage. */
  readonly apex: Point;
  /** The touch on the loser's side, short of the name's centre. */
  readonly touch: Point;
  /** Off the stage's edge behind the loser, rising. */
  readonly exit: Point;
};

export function shotPath(stage: Box, winner: Box, loser: Box, side: Position): ShotPath {
  const dir = side === 'left' ? 1 : -1;
  const start = {
    x: (dir > 0 ? winner.right + 6 : winner.left - 6) - stage.left,
    y: winner.top - stage.top + winner.height / 2,
  };
  const touch = {
    x: loser.left - stage.left + loser.width / 2 - 26 * dir,
    y: loser.top - stage.top + loser.height / 2 + 10,
  };
  return {
    dir,
    start,
    apex: { x: stage.width / 2, y: start.y - 46 },
    touch,
    exit: { x: dir > 0 ? stage.width + 20 : -20, y: touch.y - 60 },
  };
}
