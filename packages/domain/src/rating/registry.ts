import { createRegistry } from '../shared/registry.js';
import type { Registry } from '../shared/registry.js';
import type { RatingCalculator } from './calculator.js';
import { eloCalculator } from './elo/elo.calculator.js';
import type { EloParams } from './elo/params.js';

export const ratingCalculators: Registry<RatingCalculator<EloParams>> = createRegistry([
  eloCalculator,
]);
