import { describe, expect, it } from 'vitest';
import { leagueWithTwo, OPPONENT_ID, recordJ3, startBo1 } from '../testing/match-fixtures.js';
import { ACTOR_ID } from '../testing/use-case-setup.js';
import { deleteMatch } from './commands/delete-match.command.js';
import { ratedHistory } from './rated-history.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const load = (s: Setup) => s.deps.store.read((tx) => ratedHistory.load(tx, s.leagueId));

describe('ratedHistory.load (RT-2)', () => {
  it('is version 0 with no matches for a league without history', async () => {
    const s = await leagueWithTwo();
    expect(await load(s)).toEqual({ version: 0, matches: [] });
  });

  it('keeps rated, played, not deleted matches in play order with the winner of the outcome', async () => {
    const s = await leagueWithTwo();
    const late = await recordJ3(s, { playedAt: 5000 });
    const early = await recordJ3(s, {
      playedAt: 1000,
      outcome: {
        kind: 'played',
        winner: 'B',
        games: [
          [7, 11],
          [7, 11],
          [7, 11],
        ],
      },
    });
    const tieLow = await recordJ3(s, { playedAt: 3000 });
    const tieHigh = await recordJ3(s, { playedAt: 3000 });
    await recordJ3(s, { rated: false });
    await recordJ3(s, { outcome: { kind: 'walkover', winner: 'A' } });
    await startBo1(s);
    const deleted = await recordJ3(s, { playedAt: 100 });
    await deleteMatch(s.deps)(s.ctx, { matchId: deleted });

    const history = await load(s);
    const players = { a: ACTOR_ID, b: OPPONENT_ID };
    expect(history.matches).toEqual([
      { matchId: early, playedAt: 1000, ...players, winner: 'B' },
      { matchId: tieLow, playedAt: 3000, ...players, winner: 'A' },
      { matchId: tieHigh, playedAt: 3000, ...players, winner: 'A' },
      { matchId: late, playedAt: 5000, ...players, winner: 'A' },
    ]);
    const stored = await s.deps.store.read((tx) => tx.get('leagueHistory', s.leagueId));
    expect(history.version).toBe(stored?.version);
    expect(history.version).toBeGreaterThan(0);
  });
});
