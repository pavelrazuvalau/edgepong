import { describe, it } from 'vitest';
import type { MakeStore } from './journey-harness.js';
import { journeyJ2 } from './journey-live.js';
import { journeyPaging } from './journey-paging.js';
import { journeyJ3, journeyJ8 } from './journey-results.js';
import { journeyStale } from './journey-stale.js';

export interface JourneyOptions {
  /** Prints the log lines of the lost-refresh journey (the showcase of real log lines); off by default. */
  readonly printLog?: boolean;
}

/**
 * The product journeys of spec 4a §10 (J2, J3, J8, a lost refresh) plus MT-5 paging end to end through `createAppCore`, each
 * on a new store from `makeStore`. They use only the `Store` port, so they run against every implementation.
 */
export function describeJourneys(
  name: string,
  makeStore: MakeStore,
  options: JourneyOptions = {},
): void {
  describe(`journeys: ${name}`, () => {
    it('J2: a live Bo3 with a let, an undo and a timeout, confirmed: both see Δ of equal size', () =>
      journeyJ2(makeStore));
    it('J3: a result entered after the fact counts at once; its correction recomputes the rating', () =>
      journeyJ3(makeStore));
    it('J8: one player in two leagues has a rating in each; a match in one leaves the other untouched', () =>
      journeyJ8(makeStore));
    it('MT-5: history paged over several pages keeps one order; a deleted cursor keeps its place', () =>
      journeyPaging(makeStore));
    it('a refresh that loses its race leaves a right leaderboard, fresh: false; the next refresh persists it', () =>
      journeyStale(makeStore, options.printLog === true));
  });
}
