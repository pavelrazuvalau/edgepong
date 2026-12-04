import { EXPECTED_E9 } from './expected-table.js';

const ONE = 1_000_000_000;
const MAX_DIFF = EXPECTED_E9.length - 1;

/**
 * Expected score x 10^9 (an integer) of a player rated `ra` against `rb` (PRD §4.3), read from the
 * committed table: no floating-point `pow` at runtime, so the result is engine-independent.
 * Differences beyond +-2000 are clamped.
 */
export function expectedScoreE9(ra: number, rb: number): number {
  const d = Math.max(-MAX_DIFF, Math.min(MAX_DIFF, ra - rb));
  return d >= 0 ? (EXPECTED_E9[d] as number) : ONE - (EXPECTED_E9[-d] as number);
}
