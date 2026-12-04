import type { MatchOutcome, MatchRules, ScoreEvent } from '@edgepong/contracts';
import { shuffle, type RandomSource } from '@edgepong/domain';
import { points } from './match-fixtures.js';

type Side = 'A' | 'B';

const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

/** True with probability 1 / `n`. */
export const oneIn = (random: RandomSource, n: number): boolean => random.nextInt(n) === 0;

/** A random element of a non-empty list, or undefined for an empty one. */
export const pick = <T>(random: RandomSource, items: readonly T[]): T | undefined =>
  items.length === 0 ? undefined : items[random.nextInt(items.length)];

/** One game won by `winner` under 11-point rules: 11 to 0…9, or a deuce game won by two. */
function game(random: RandomSource, winner: Side, rules: MatchRules): [number, number] {
  const deuce = oneIn(random, 6);
  const top = deuce ? rules.pointsPerGame + 1 + random.nextInt(3) : rules.pointsPerGame;
  const low = deuce ? top - rules.winBy : random.nextInt(rules.pointsPerGame - rules.winBy + 1);
  return winner === 'A' ? [top, low] : [low, top];
}

/** A valid after-the-fact outcome under `rules`: mostly played to the end, sometimes a walkover. */
export function randomOutcome(random: RandomSource, rules: MatchRules): MatchOutcome {
  const winner: Side = oneIn(random, 2) ? 'A' : 'B';
  if (oneIn(random, 8)) return { kind: 'walkover', winner };
  const lost = random.nextInt(rules.gamesToWin);
  const order = shuffle(
    [...Array<Side>(rules.gamesToWin - 1).fill(winner), ...Array<Side>(lost).fill(other(winner))],
    random,
  );
  const games = [...order, winner].map((side) => game(random, side, rules));
  return { kind: 'played', winner, games };
}

/** The events of a live best-of-one game in two batches: everything but the end, then the end (MT-7). */
export interface LiveScript {
  readonly body: readonly ScoreEvent[];
  readonly end: readonly ScoreEvent[];
}

/**
 * A best-of-one game to 11 won by a random side, the loser on 0…9, with a let and a loser's point that is
 * undone somewhere in it (never reaching 11, so the game cannot end early). One in five is abandoned instead:
 * the winner's last point never comes, the opponent retires.
 */
export function randomLiveScript(random: RandomSource): LiveScript {
  const winner: Side = oneIn(random, 2) ? 'A' : 'B';
  const loser = other(winner);
  const rally = shuffle([...points(winner, 10), ...points(loser, random.nextInt(10))], random);
  const at = (n: number) => random.nextInt(n + 1);
  rally.splice(at(rally.length), 0, { type: 'let.called' });
  rally.splice(at(rally.length), 0, ...points(loser, 1), { type: 'event.undone' });
  if (oneIn(random, 5)) {
    return { body: rally, end: [{ type: 'match.abandoned', reason: 'retired', winner }] };
  }
  return { body: rally, end: points(winner, 1) };
}
