import type { DrawTournamentInput } from '@edgepong/contracts';
import { err, ok, type RandomSource, type Result } from '@edgepong/domain';
import {
  seedByRating,
  seedManual,
  seedRandom,
  type EntryId,
  type SeededEntry,
} from '@edgepong/domain/tournament';
import { appError, type AppCoreError } from '../shared/app-core-error.js';
import type { ReadTx } from '../shared/store.js';
import { seedingRatingsPort } from './seeding-ratings.js';

/** The field of a draw: the entered players, sorted by player id (spec 4b §8). */
export interface Field {
  readonly leagueId: string;
  readonly playerIds: readonly string[];
}

type Seeded = Result<readonly SeededEntry[], AppCoreError>;
type Method = DrawTournamentInput['method'];
type Seeder = (
  tx: ReadTx,
  field: Field,
  input: DrawTournamentInput,
  random: RandomSource,
) => Promise<Seeded>;

const asEntry = (playerId: string): EntryId => playerId as EntryId;

/**
 * A manual order must name every entry exactly once: the first id listed twice (`order-repeats`, from the domain),
 * else the first one not entered (`order-not-entered`), else the first entered one missing (`order-missing`).
 */
function manual(field: Field, order: readonly string[]): Seeded {
  const seeded = seedManual(order.map(asEntry));
  if (!seeded.ok) {
    const { error } = seeded;
    if (error.code === 'ENTRIES_INVALID') return err(appError('ENTRIES_INVALID', error.details));
    // `seedManual` returns ENTRIES_INVALID only; any other code is a domain contract break.
    throw new Error(`seedManual returned ${error.code}`);
  }
  const entered = new Set(field.playerIds);
  const stranger = order.find((id) => !entered.has(id));
  if (stranger !== undefined) {
    return err(
      appError('ENTRIES_INVALID', { reason: 'order-not-entered', entryId: asEntry(stranger) }),
    );
  }
  const listed = new Set(order);
  const missing = field.playerIds.find((id) => !listed.has(id));
  return missing === undefined
    ? ok(seeded.value)
    : err(appError('ENTRIES_INVALID', { reason: 'order-missing', entryId: asEntry(missing) }));
}

/** One seeding per draw method (TR-3); the domain decides, the core only gathers its inputs. */
const SEEDERS: Readonly<Record<Method, Seeder>> = {
  rating: async (tx, field, _input, random) => {
    const ratings = await seedingRatingsPort.ratings(tx, field.leagueId, field.playerIds);
    return ok(
      seedByRating(
        ratings.map((r) => ({ entryId: asEntry(r.playerId), rating: r.rating })),
        random,
      ),
    );
  },
  manual: (_tx, field, input) => Promise.resolve(manual(field, input.order ?? [])),
  random: (_tx, field, _input, random) =>
    Promise.resolve(ok(seedRandom(field.playerIds.map(asEntry), random))),
};

/**
 * Seeds `field` by the method of `input` (spec 4b §5.2): by the current league rating (a player without rated
 * matches has the start rating; equal ratings by lot), in the organizer's order (every entry once, else
 * `ENTRIES_INVALID { reason, entryId }`), or by lot. `random` is the draw's seeding lot; the field comes sorted by player
 * id, so the same field gives the same seeds whatever order its entries were added in.
 */
export const seedField = (
  tx: ReadTx,
  field: Field,
  input: DrawTournamentInput,
  random: RandomSource,
): Promise<Seeded> => SEEDERS[input.method](tx, field, input, random);
