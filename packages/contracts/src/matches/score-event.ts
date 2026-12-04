import { z } from 'zod';
import { MatchOutcome } from './match-outcome.js';

const Side = z.enum(['A', 'B']);

export const PointReason = z.enum([
  'rally',
  'service-fault',
  'obstruction',
  'double-bounce',
  'volley',
  'penalty',
  'expedite-13-returns',
  'other',
]);
export type PointReason = z.infer<typeof PointReason>;

export const ScoreEvent = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('match.started'),
    firstServer: Side,
    sides: z.strictObject({ left: Side }).readonly(),
  }),
  z.strictObject({
    type: z.literal('point.won'),
    side: Side,
    reason: PointReason.exclude(['penalty']).optional(),
  }),
  z.strictObject({
    type: z.literal('let.called'),
    reason: z.enum(['net-serve', 'disturbance', 'other']).optional(),
  }),
  z.strictObject({ type: z.literal('timeout.taken'), side: z.enum(['A', 'B', 'both']) }),
  z.strictObject({
    type: z.literal('card.issued'),
    side: Side,
    card: z.enum(['yellow', 'yellow-red', 'red']),
    note: z.string().optional(),
  }),
  z.strictObject({ type: z.literal('expedite.started'), ballInPlay: z.boolean() }),
  z.strictObject({ type: z.literal('server.corrected'), server: Side }),
  z.strictObject({ type: z.literal('sides.swapped') }),
  z.strictObject({ type: z.literal('event.undone') }),
  z.strictObject({
    type: z.literal('match.abandoned'),
    reason: z.enum(['retired', 'walkover', 'disqualified', 'other']),
    winner: Side.optional(),
  }),
  z.strictObject({
    type: z.literal('result.corrected'),
    outcome: MatchOutcome,
    reason: z.string(),
  }),
]);
export type ScoreEvent = z.infer<typeof ScoreEvent>;
