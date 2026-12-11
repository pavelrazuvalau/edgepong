import type { RandomSource } from '../../../shared/lib/random';

/** A random toss: the end that serves first and how often the ball bounces over the net before it lands there. */
export interface Toss {
  readonly serving: 'left' | 'right';
  readonly bounces: number;
}

/** The bounce counts whose parity lands the ball on each end (spec §7.4): even on the left, odd on the right. */
const BOUNCES = { left: [6, 8, 10], right: [7, 9, 11] } as const;

/**
 * A fair toss (spec §7.4): the serving end is drawn 50/50 from `random`, then the bounce count uniformly among the
 * counts in 6…11 whose parity lands on that end, so the animation always ends where the draw says.
 */
export function drawToss(random: RandomSource): Toss {
  const serving = random.nextUint32() % 2 === 0 ? 'left' : 'right';
  const counts = BOUNCES[serving];
  return { serving, bounces: counts[random.nextUint32() % counts.length] ?? counts[0] };
}
