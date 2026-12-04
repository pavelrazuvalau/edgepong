/** A won/lost pair (games or points) compared without division. */
export interface Ratio {
  won: number;
  lost: number;
}

/**
 * Order classes, low to high: 0/x (x > 0) = 0; 0/0 = no result yet, treated as "no losses"
 * just above 0/x; finite positive ratios; x/0 (x > 0) = infinite. Within a class ratios are
 * compared by cross-multiplication, so x/0 equals y/0 (both unbeaten) and 0/x equals 0/y: such
 * a tie falls through to the next criterion (point ratio, then lot).
 */
function classOf({ won, lost }: Ratio): number {
  if (lost === 0) return won > 0 ? 3 : 1;
  return won === 0 ? 0 : 2;
}

/** > 0 when x ranks higher, < 0 when y does, 0 when equal; never NaN. */
export function compareRatio(x: Ratio, y: Ratio): number {
  const byClass = classOf(x) - classOf(y);
  if (byClass !== 0) return byClass;
  return x.won * y.lost - y.won * x.lost;
}
