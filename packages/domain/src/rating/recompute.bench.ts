import { describe, test } from 'vitest';
import type { MatchId, PlayerId } from '../shared/ids.js';
import { seededRandom } from '../shared/random.js';
import type { RatedMatch } from './calculator.js';
import { eloCalculator } from './elo/elo.calculator.js';
import { DEFAULT_ELO_PARAMS } from './elo/params.js';

const PLAYERS = 50;
const COUNT = 10_000;

function generate(): RatedMatch[] {
  const random = seededRandom('rating-bench');
  const out: RatedMatch[] = [];
  for (let i = 0; i < COUNT; i += 1) {
    const a = random.nextInt(PLAYERS);
    const b = (a + 1 + random.nextInt(PLAYERS - 1)) % PLAYERS;
    out.push({
      matchId: `m${String(i).padStart(5, '0')}` as MatchId,
      playedAt: 1_000 * (i + 1),
      a: `p${a}` as PlayerId,
      b: `p${b}` as PlayerId,
      winner: random.nextInt(2) === 0 ? 'A' : 'B',
    });
  }
  return out;
}

const matches = generate();

describe('rating recompute (PRD §5: < 1000 ms)', () => {
  test('10,000 matches, 50 players', async ({ bench }) => {
    await bench('recompute', () => {
      eloCalculator.recompute({ params: DEFAULT_ELO_PARAMS, start: new Map(), matches });
    }).run();
  });
});
