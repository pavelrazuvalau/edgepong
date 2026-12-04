import { z } from 'zod';
import { commonFields, PlayerIdField } from '../shared/record-fields.js';

/** The id of the one `localProfile` record. */
export const LOCAL_PROFILE_ID = 'local-profile';

/** Local mode only: who "me" is on this device, the source of `ctx.actor` (spec 4a §5.1). */
export const LocalProfileRecord = z
  .strictObject({
    id: z.literal(LOCAL_PROFILE_ID),
    ...commonFields,
    playerId: PlayerIdField,
  })
  .readonly();
export type LocalProfileRecord = z.infer<typeof LocalProfileRecord>;
