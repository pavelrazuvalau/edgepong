import { createRegistry } from '../shared/registry.js';
import type { Registry } from '../shared/registry.js';
import { err } from '../shared/result.js';
import type { RatingCalculator } from './calculator.js';
import { eloCalculator } from './elo/elo.calculator.js';

/**
 * Erases the params type for the registry. `recompute` re-validates its params first, so an
 * `unknown` that was not produced by `validateParams` yields `RATING_PARAMS_INVALID`.
 */
export function asUnknownCalculator<P>(c: RatingCalculator<P>): RatingCalculator<unknown> {
  return {
    id: c.id,
    validateParams: (input) => c.validateParams(input),
    recompute({ params, start, matches }) {
      const valid = c.validateParams(params);
      if (!valid.ok) return err(valid.error);
      return c.recompute({ params: valid.value, start, matches });
    },
  };
}

export const ratingCalculators: Registry<RatingCalculator<unknown>> = createRegistry([
  asUnknownCalculator(eloCalculator),
]);
