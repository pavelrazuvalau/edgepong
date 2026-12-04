/**
 * Round-robin schedule by the circle method; positions are 1-based. Odd sizes get a bye slot
 * (position size + 1) whose pairings are dropped, so every player sits out exactly once.
 *
 * Last-round rule (Reg 3.7.5.5): the pair `[q, q + 1]` must be played in the last round. Every pair
 * occurs in exactly one round, so we find the round holding it and rotate the round order
 * cyclically until that round is last. Rotation keeps each round a valid matching and the
 * schedule a full round-robin; only the order of rounds changes.
 */
export function bergerRounds(
  size: number,
  lastRoundPair: readonly [number, number] | null,
): [number, number][][] {
  if (size < 2) return [];
  const slots = size % 2 === 0 ? size : size + 1;
  const rounds: [number, number][][] = [];
  for (let r = 0; r < slots - 1; r += 1) {
    // Position `slots` stays fixed, the others rotate by r.
    const ring = Array.from({ length: slots - 1 }, (_, i) => ((i + r) % (slots - 1)) + 1);
    const pairs: [number, number][] = [[ring[0] as number, slots]];
    for (let i = 1; i < slots / 2; i += 1) {
      pairs.push([ring[i] as number, ring[slots - 1 - i] as number]);
    }
    rounds.push(
      pairs
        .filter(([a, b]) => a <= size && b <= size)
        .map(([a, b]): [number, number] => [Math.min(a, b), Math.max(a, b)]),
    );
  }
  if (lastRoundPair === null) return rounds;
  const [lo, hi] = lastRoundPair;
  const at = rounds.findIndex((round) => round.some(([a, b]) => a === lo && b === hi));
  if (at < 0) return rounds;
  return [...rounds.slice(at + 1), ...rounds.slice(0, at + 1)];
}
