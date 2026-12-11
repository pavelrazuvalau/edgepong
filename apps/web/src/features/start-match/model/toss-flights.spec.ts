import { describe, expect, it } from 'vitest';
import { drawToss } from '../../../entities/match';
import { seededRandom } from '../../../shared/lib/random';
import { tossFlights } from './toss-flights';

describe('tossFlights', () => {
  it('starts on the left and crosses the net once per bounce', () => {
    expect(tossFlights(6)).toEqual([
      ['left', 'right'],
      ['right', 'left'],
      ['left', 'right'],
      ['right', 'left'],
      ['left', 'right'],
      ['right', 'left'],
    ]);
  });

  it('always lands on the end drawToss chose', () => {
    for (let seed = 0; seed < 200; seed += 1) {
      const toss = drawToss(seededRandom(seed));
      const flights = tossFlights(toss.bounces);
      expect(flights).toHaveLength(toss.bounces);
      expect(flights.at(-1)?.[1]).toBe(toss.serving);
    }
  });
});
