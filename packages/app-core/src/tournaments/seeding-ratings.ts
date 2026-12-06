import { seedingRatings } from '../rating/index.js';
import type { ReadTx } from '../shared/store.js';

/**
 * How a draw by rating reads the field's ratings (TR-3, spec 4b §5.2): implemented by `rating`
 * (`rating/seeding-port.ts`), the owner of the projection, as `matches` implements `RatedHistoryPort` for
 * `rating`. The dependency goes `tournaments` → `rating` only.
 */
export interface SeedingRatingsPort {
  /** The current league rating of each of `playerIds`, in their order; the league's start rating without one. */
  ratings(
    tx: ReadTx,
    leagueId: string,
    playerIds: readonly string[],
  ): Promise<readonly { readonly playerId: string; readonly rating: number }[]>;
}

export const seedingRatingsPort: SeedingRatingsPort = { ratings: seedingRatings };
