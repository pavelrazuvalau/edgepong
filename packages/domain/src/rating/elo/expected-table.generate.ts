/** Largest rating difference the table covers; larger differences are clamped. */
export const EXPECTED_TABLE_MAX_DIFF = 2000;

/**
 * Expected score x 10^9 of the player rated `d` points higher, for `d = 0..2000`, rounded half
 * away from zero. The committed `expected-table.ts` is this output; a spec keeps them equal, so
 * runtime never depends on the host's `Math.pow`.
 */
export function computeExpectedTable(): number[] {
  return Array.from({ length: EXPECTED_TABLE_MAX_DIFF + 1 }, (_, d) =>
    Math.round(1e9 / (1 + 10 ** (-d / 400))),
  );
}
