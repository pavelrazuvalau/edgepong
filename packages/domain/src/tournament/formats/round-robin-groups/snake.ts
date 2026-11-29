import type { SeededEntry } from '../../format.js';

/**
 * Snake seeding: seeds 1..g go to groups 1..g, the next g seeds to groups g..1, and so on.
 * Group sizes differ by at most one, the larger groups come first. Inside a group the entries
 * stay in seed order (that order is the group position used by the Berger schedule).
 */
export function snakeGroups(entries: readonly SeededEntry[], groupCount: number): SeededEntry[][] {
  const groups: SeededEntry[][] = Array.from({ length: groupCount }, () => []);
  const sorted = [...entries].sort((x, y) => x.seed - y.seed);
  sorted.forEach((entry, i) => {
    const row = Math.floor(i / groupCount);
    const col = i % groupCount;
    groups[row % 2 === 0 ? col : groupCount - 1 - col]?.push(entry);
  });
  return groups;
}
