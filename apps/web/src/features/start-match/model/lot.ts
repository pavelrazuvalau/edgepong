import type { Side } from '@edgepong/domain';

/** What the winner of the lot chooses (Law 2.13.1): to serve, to receive, or the end to start at. */
export type LotChoice = 'serve' | 'receive' | 'end';

/**
 * The lot and the choices after it (Law 2.13.1–2.13.2). The winner chooses to serve, to receive or the end; the
 * opponent takes the other choice: the end after serve or receive (made with "Swap sides"), serve or receive
 * (`answer`) after the end.
 */
export interface Lot {
  readonly winner: Side;
  readonly choice: LotChoice | null;
  /** The opponent's choice when the winner chose the end. */
  readonly answer: 'serve' | 'receive' | null;
}

const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

/** The lot won by the player standing at the drawn end (`drawToss`'s `lotEnd`), nothing chosen yet. */
export function drawnLot(end: 'left' | 'right', leftSide: Side): Lot {
  return { winner: end === 'left' ? leftSide : other(leftSide), choice: null, answer: null };
}

/** The winner's choice; a new choice drops the opponent's answer. */
export function choose(lot: Lot, choice: LotChoice): Lot {
  return { ...lot, choice, answer: null };
}

/** Who serves first once the choices are made; null while one is missing. */
export function lotServer(lot: Lot): Side | null {
  const { winner, choice, answer } = lot;
  if (choice === 'serve') return winner;
  if (choice === 'receive') return other(winner);
  if (choice === 'end' && answer !== null) return answer === 'serve' ? other(winner) : winner;
  return null;
}
