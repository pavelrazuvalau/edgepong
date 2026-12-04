import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import { other } from '../../shared/side.js';
import { awardPoint } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { FoldState } from '../fold-state.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type CardIssued = Extract<ScoreEvent, { type: 'card.issued' }>;

/**
 * Cards (Reg 3.5.2.3, HMO 17.3.1, 17.3.2): `yellow` warns, `yellow-red` after a warning gives the
 * opponent 1 point, then 2; a third `yellow-red` (and a `yellow-red` without a warning, or a second
 * `yellow`) is rejected as `CARD_SEQUENCE_INVALID`: the referral to the referee after 3 penalty
 * points (Reg 3.5.2.4) is recorded as a `red` card, which suspends play. Penalty points are
 * awarded one at a time, so they carry over into the next game and stop when the match ends.
 */
export const cardIssued: Handler<CardIssued> = (s, e, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  const card = s.cards[e.side];
  if (e.card === 'red') return ok({ ...s, suspendedBy: e.side });
  if (e.card === 'yellow') {
    if (card.warned) return err(domainError('CARD_SEQUENCE_INVALID'));
    return ok(withCard(s, e.side, { ...card, warned: true }));
  }
  if (!card.warned || card.yellowReds >= 2) return err(domainError('CARD_SEQUENCE_INVALID'));
  const points = card.yellowReds + 1;
  let next = withCard(s, e.side, {
    ...card,
    yellowReds: card.yellowReds === 0 ? 1 : 2,
  });
  let awarded = 0;
  while (awarded < points && next.status === 'in-progress') {
    next = awardPoint(next, other(e.side), rules);
    awarded += 1;
  }
  const own = next.cards[e.side];
  return ok(
    withCard(next, e.side, { ...own, penaltyPointsAwarded: own.penaltyPointsAwarded + awarded }),
  );
};

const withCard = (
  s: FoldState,
  side: CardIssued['side'],
  card: FoldState['cards']['A'],
): FoldState => ({
  ...s,
  cards: { ...s.cards, [side]: card },
});
