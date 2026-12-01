/**
 * Seeded places (Reg 3.6.2.3): rank 1 at the top of the first half, rank 2 at the bottom of the
 * second; ranks 3–4 at the bottom of the first half / top of the second; 5–8 at the bottom of
 * the odd-numbered / top of the even-numbered quarters; 9–16 the same for eighths, 17–32 for
 * sixteenths; the pattern goes on for larger draws. A tier is named by its number of zones
 * (`parts`): 1 for ranks 1–2, 2 for 3–4, 4 for 5–8, … Together the tiers cover every place.
 */

/** Zones of the tier holding `rank`: 1 for ranks 1–2, 2 for 3–4, 4 for 5–8, 8 for 9–16, … */
export function tierParts(rank: number): number {
  let parts = 1;
  while (2 * parts < rank) parts *= 2;
  return parts;
}

/** The bottom place of each odd-numbered zone and the top place of each even-numbered one. */
export function placesOf(parts: number, size: number): number[] {
  const unit = size / parts;
  return Array.from({ length: parts }, (_, i) => (i % 2 === 0 ? (i + 1) * unit : i * unit + 1));
}

/** Reg 3.6.2.3 places of the tier holding `rank` (≥ 3). */
export function tierPlaces(rank: number, size: number): number[] {
  return placesOf(tierParts(rank), size);
}

/** The tier (`parts`) each place belongs to, by place − 1. */
export function placeTiers(size: number): number[] {
  const out = Array.from({ length: size }, () => 1);
  for (let parts = 2; parts < size; parts *= 2) {
    for (const p of placesOf(parts, size)) out[p - 1] = parts;
  }
  return out;
}
