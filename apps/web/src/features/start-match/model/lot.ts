import type { Side } from '@edgepong/domain';

/** What the winner of the lot chooses (Law 2.13.1): to serve, to receive, or the end to start at. */
export type LotChoice = 'serve' | 'receive' | 'end';

/**
 * The lot and the choices after it (Law 2.13.1–2.13.2). The winner chooses to serve, to receive or the end; the
 * opponent takes the other choice: the end after serve or receive (made with "Swap sides"), serve or receive
 * (`answer`) after the end. Only a lot whose winner chose the end carries an answer.
 */
export type Lot =
  | { readonly winner: Side; readonly choice: null }
  | { readonly winner: Side; readonly choice: 'serve' | 'receive' }
  | {
      readonly winner: Side;
      readonly choice: 'end';
      /** The opponent's choice; null until made. */
      readonly answer: 'serve' | 'receive' | null;
    };

const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

/** The lot won by the player standing at the drawn end (`drawToss`'s `lotEnd`), nothing chosen yet. */
export function drawnLot(end: 'left' | 'right', leftSide: Side): Lot {
  return { winner: end === 'left' ? leftSide : other(leftSide), choice: null };
}

/** The winner's choice; a new choice drops the opponent's answer. */
export function choose(lot: Lot, choice: LotChoice): Lot {
  return choice === 'end'
    ? { winner: lot.winner, choice, answer: null }
    : { winner: lot.winner, choice };
}

/** The opponent's answer after the winner chose the end; any other lot stays as it is. */
export function answer(lot: Lot, reply: 'serve' | 'receive'): Lot {
  return lot.choice === 'end' ? { ...lot, answer: reply } : lot;
}

/** Who serves first once the choices are made; null while one is missing. */
export function lotServer(lot: Lot): Side | null {
  if (lot.choice === 'serve') return lot.winner;
  if (lot.choice === 'receive') return other(lot.winner);
  if (lot.choice === 'end' && lot.answer !== null) {
    return lot.answer === 'serve' ? other(lot.winner) : lot.winner;
  }
  return null;
}
