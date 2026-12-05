import { TournamentPlan } from '@edgepong/contracts';
import { z } from 'zod';
import {
  commonFields,
  EpochMsField,
  LeagueIdField,
  PlayerIdField,
  TournamentIdField,
} from '../shared/record-fields.js';

/** A calendar day, `YYYY-MM-DD`: compared as text, which is calendar order. */
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'expected YYYY-MM-DD' });

/**
 * A tournament of a league (spec 4b §4.1, TR-1). Only decisions are stored: the plan, the entries' draw and
 * `cancelled`; fixtures, standings and "complete" are projected from the entries and the linked matches.
 * `draw` (method, the seed of every lot, when) is set by the draw: null exactly while `status` is `draft`.
 * `plan` is the contracts' shape; whether its stages fit their formats is judged by the domain.
 */
export const TournamentRecord = z
  .strictObject({
    id: TournamentIdField,
    ...commonFields,
    leagueId: LeagueIdField,
    name: z
      .string()
      .min(1)
      .max(60)
      .refine((s) => s.trim() === s, 'must be trimmed'),
    startsOn: IsoDate.nullable(),
    endsOn: IsoDate.nullable(),
    rated: z.boolean(),
    plan: TournamentPlan,
    status: z.enum(['draft', 'drawn', 'cancelled']),
    draw: z
      .strictObject({
        method: z.enum(['rating', 'manual', 'random']),
        seed: z.string().min(1),
        at: EpochMsField,
      })
      .readonly()
      .nullable(),
    createdBy: PlayerIdField,
  })
  .refine((t) => (t.draw === null) === (t.status === 'draft'), {
    path: ['draw'],
    message: 'a draft has no draw, a drawn or cancelled tournament has one',
  })
  .refine((t) => t.startsOn === null || t.endsOn === null || t.endsOn >= t.startsOn, {
    path: ['endsOn'],
    message: 'endsOn must not be before startsOn',
  })
  .readonly();
export type TournamentRecord = z.infer<typeof TournamentRecord>;
