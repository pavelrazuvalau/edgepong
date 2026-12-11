import { LiveMatchState, type ScoreEvent } from '@edgepong/contracts';
import { foldMatch, type MatchRules } from '@edgepong/domain/scoring';

export const BO3: MatchRules = {
  gamesToWin: 2,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};

/** The live state after `events` (A serves first from the left end), folded by the domain. */
export function liveState(events: readonly ScoreEvent[] = [], rules = BO3): LiveMatchState {
  const folded = foldMatch(rules, [
    { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ...events,
  ]);
  if (!folded.ok) throw new Error(JSON.stringify(folded.error));
  return LiveMatchState.parse(folded.value);
}

/** `n` points to `side`. */
export const points = (side: 'A' | 'B', n: number): ScoreEvent[] =>
  Array.from({ length: n }, () => ({ type: 'point.won', side }));
