import { z } from 'zod';

const Side = z.enum(['A', 'B']);

/** Points of one game, side A first. */
export const GameScore = z
  .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
  .readonly();
export type GameScore = z.infer<typeof GameScore>;

export const MatchOutcome = z.discriminatedUnion('kind', [
  z
    .strictObject({ kind: z.literal('played'), winner: Side, games: z.array(GameScore).readonly() })
    .readonly(),
  /** A match ended early: `games` are the games played so far, and the last game may be partial. */
  z
    .strictObject({
      kind: z.enum(['retired', 'disqualified']),
      winner: Side,
      games: z.array(GameScore).readonly(),
    })
    .readonly(),
  z.strictObject({ kind: z.literal('walkover'), winner: Side }).readonly(),
]);
export type MatchOutcome = z.infer<typeof MatchOutcome>;
