import type { LiveMatchState } from '@edgepong/contracts';

/**
 * Whether the folded state still reads as the match's start: no point or game, no card or penalty point, no
 * time-out, no expedite, no suspension. Two questions rest on it: whether a session can rebuild the start from the
 * state alone (`openingLog`), and whether the match is still unplayed, so a walkover can end it (Reg 3.7.5.1; the
 * referee's End match dialog). Events that leave no trace in the state (a let, `server.corrected`,
 * `sides.swapped`) do not count here: a let is a rally (Law 2.5), so the scorer also checks the lets its own
 * session stored (`ScorerSession.letCalled`); a let stored before the session opened is not seen (audit D13).
 */
export function unplayed(state: LiveMatchState): boolean {
  const untouched = (side: 'A' | 'B') => {
    const card = state.cards[side];
    return (
      !card.warned &&
      card.yellowReds === 0 &&
      card.penaltyPointsAwarded === 0 &&
      !state.timeoutsUsed[side]
    );
  };
  return (
    state.games.length === 0 &&
    state.current[0] === 0 &&
    state.current[1] === 0 &&
    untouched('A') &&
    untouched('B') &&
    !state.expedite &&
    state.suspendedBy === null
  );
}
