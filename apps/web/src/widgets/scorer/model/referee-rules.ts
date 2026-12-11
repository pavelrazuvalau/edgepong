import type { LiveMatchState } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { thresholds } from '@edgepong/domain/scoring';
import type { BadgeKind } from '../../../shared/ui';

export type Card = 'yellow' | 'yellow-red' | 'red';

/**
 * The next card a player can be shown besides Red (05-live-scoring §1.1): Yellow before a warning, then
 * Yellow-red while fewer than two; after two, null (further misbehaviour goes to the referee: Red).
 *
 * This restates Reg 3.5.2.2–3.5.2.4 / HMO 17.3.1 as the domain's `card.issued` handler applies them
 * (packages/domain/src/scoring/handlers/card-issued.ts): @edgepong/domain exposes no "next card" query, and the
 * referee panel has only the folded state, not the log a trial `foldMatch` would need. It is an affordance only:
 * the core still rejects an illegal card (`CARD_SEQUENCE_INVALID`).
 */
export function nextCard(state: LiveMatchState, side: Side): 'yellow' | 'yellow-red' | null {
  const cards = state.cards[side];
  if (!cards.warned) return 'yellow';
  return cards.yellowReds < 2 ? 'yellow-red' : null;
}

/** What a player has received, as marks by the name: cards in order, the red card while suspended, the timeout. */
export function marksOf(state: LiveMatchState, side: Side): BadgeKind[] {
  const cards = state.cards[side];
  return [
    ...(cards.warned ? (['yellow'] as const) : []),
    ...Array.from({ length: cards.yellowReds }, () => 'yellow-red' as const),
    ...(state.suspendedBy === side ? (['red'] as const) : []),
    ...(state.timeoutsUsed[side] ? (['timeout'] as const) : []),
  ];
}

/**
 * Whether the match is still unplayed, so a walkover can end it (Reg 3.7.5.1: a walkover is a match not played;
 * after a rally the ending is a retirement): no point or game, no card, no time-out, no expedite in the folded
 * state. A let before the first point leaves no trace in the state and does not count.
 */
export const beforeFirstRally = (state: LiveMatchState): boolean =>
  state.games.length === 0 &&
  state.current[0] + state.current[1] === 0 &&
  !state.expedite &&
  state.suspendedBy === null &&
  (['A', 'B'] as const).every(
    (side) =>
      !state.cards[side].warned && state.cards[side].yellowReds === 0 && !state.timeoutsUsed[side],
  );

export const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

/** The two sides in table order: the left end first. */
export const tableOrder = (state: LiveMatchState): [Side, Side] => [
  state.leftEnd,
  other(state.leftEnd),
];

/**
 * Whether expedite can still start: not yet on, and fewer points in the game than the domain's limit
 * (Law 2.15.2: 18, or 38 in 21-point games).
 */
export const canStartExpedite = (state: LiveMatchState): boolean =>
  !state.expedite && state.current[0] + state.current[1] < thresholds(state.rules).expediteMaxTotal;
