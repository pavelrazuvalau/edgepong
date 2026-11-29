import type { Side } from '../shared/side.js';

/** Points of one game, side A first. */
export type GameScore = readonly [a: number, b: number];

export type MatchOutcome =
  | { readonly kind: 'played'; readonly winner: Side; readonly games: readonly GameScore[] }
  | {
      readonly kind: 'retired' | 'disqualified';
      readonly winner: Side;
      /** The last game may be partial. */
      readonly games: readonly GameScore[];
    }
  | { readonly kind: 'walkover'; readonly winner: Side };

/** Only a match played to the end is rated (ADR-0008). */
export function isRatable(outcome: MatchOutcome): boolean {
  return outcome.kind === 'played';
}
