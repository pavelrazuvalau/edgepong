import type { TournamentEntryRecord } from './tournament-entry.record.js';

type Ordered = Pick<TournamentEntryRecord, 'id' | 'seed'>;

const seedRank = (e: Ordered): number => e.seed ?? Number.POSITIVE_INFINITY;

/**
 * Entries in the order a tournament shows and projects them: by seed (1 = best) once drawn, unseeded entries
 * (a draft's) after them in entry order (their ids are time-ordered UUID v7).
 */
export const inSeedOrder = <E extends Ordered>(entries: readonly E[]): readonly E[] =>
  [...entries].sort(
    (x, y) => seedRank(x) - seedRank(y) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
  );
