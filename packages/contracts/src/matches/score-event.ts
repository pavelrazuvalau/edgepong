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
  z
    .strictObject({
      type: z.literal('match.started'),
      firstServer: Side,
      sides: z.strictObject({ left: Side }).readonly(),
    })
    .readonly(),
  z
    .strictObject({
      type: z.literal('point.won'),
      side: Side,
      reason: z.exactOptional(PointReason.exclude(['penalty'])),
    })
    .readonly(),
  z
    .strictObject({
      type: z.literal('let.called'),
      reason: z.exactOptional(z.enum(['net-serve', 'disturbance', 'other'])),
    })
    .readonly(),
  z.strictObject({ type: z.literal('timeout.taken'), side: z.enum(['A', 'B', 'both']) }).readonly(),
  z
    .strictObject({
      type: z.literal('card.issued'),
      side: Side,
      card: z.enum(['yellow', 'yellow-red', 'red']),
      note: z.exactOptional(z.string()),
    })
    .readonly(),
  z.strictObject({ type: z.literal('expedite.started'), ballInPlay: z.boolean() }).readonly(),
  z.strictObject({ type: z.literal('server.corrected'), server: Side }).readonly(),
  z.strictObject({ type: z.literal('sides.swapped') }).readonly(),
  z.strictObject({ type: z.literal('event.undone') }).readonly(),
  z
    .strictObject({
      type: z.literal('match.abandoned'),
      reason: z.enum(['retired', 'walkover', 'disqualified', 'other']),
      winner: z.exactOptional(Side),
    })
    .readonly(),
  z
    .strictObject({
      type: z.literal('result.corrected'),
      outcome: MatchOutcome,
      reason: z.string(),
    })
    .readonly(),
]);
export type ScoreEvent = z.infer<typeof ScoreEvent>;
