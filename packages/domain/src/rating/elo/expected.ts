/** Expected score of a player rated `ra` against `rb` (PRD §4.3). */
export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}
