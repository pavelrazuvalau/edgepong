import { z } from 'zod';

/** Shape and cross-field check mirror `validateRules` in `@edgepong/domain`. */
export const MatchRules = z
  .strictObject({
    gamesToWin: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    pointsPerGame: z.union([z.literal(11), z.literal(21)]),
    winBy: z.literal(2),
    servesPerTurn: z.union([z.literal(2), z.literal(5)]),
    deuceServesPerTurn: z.literal(1),
    swapEndsInDecider: z.boolean(),
  })
  .refine((r) => (r.pointsPerGame === 11 ? r.servesPerTurn === 2 : r.servesPerTurn === 5), {
    path: ['servesPerTurn'],
    message: 'servesPerTurn must match pointsPerGame (11 -> 2, 21 -> 5)',
  })
  .readonly();
export type MatchRules = z.infer<typeof MatchRules>;
