import { describe, expect, it } from 'vitest';
import { removeMember } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { leagueWithTwo, OPPONENT_ID, recordJ3 } from '../../testing/match-fixtures.js';
import { refresh, seedMember } from '../../testing/rating-fixtures.js';
import { ACTOR_ID, seedPlayer } from '../../testing/use-case-setup.js';
import { playerRatingHistory } from './player-rating-history.query.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const historyOf = (s: Setup, playerId: string) =>
  playerRatingHistory(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });

describe('rating.playerHistory (RT-3)', () => {
  it('lists the rated matches of a player oldest first, with playedAt', async () => {
    const s = await leagueWithTwo();
    const later = await recordJ3(s, { playedAt: 2000 });
    const earlier = await recordJ3(s, { playedAt: 1000 });
    await recordJ3(s, { playedAt: 3000, rated: false });
    await refresh(s);

    expect(await historyOf(s, OPPONENT_ID)).toEqual({
      ok: true,
      value: {
        fresh: true,
        entries: [
          { matchId: earlier, playedAt: 1000, before: 1500, after: 1480, delta: -20 },
          { matchId: later, playedAt: 2000, before: 1480, after: 1462, delta: -18 },
        ],
      },
    });
  });

  it('a stale projection is recomputed in memory: fresh false', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s, { playedAt: 1000 });
    await refresh(s);
    const added = await recordJ3(s, { playedAt: 2000 });

    const r = await historyOf(s, ACTOR_ID);
    expect(r).toMatchObject({
      ok: true,
      value: { fresh: false, entries: [{ after: 1520 }, { matchId: added, after: 1538 }] },
    });
  });

  it('a removed member keeps their history', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: OPPONENT_ID });
    expect(await historyOf(s, OPPONENT_ID)).toMatchObject({
      ok: true,
      value: { fresh: true, entries: [{ delta: -20 }] },
    });
  });

  it('a member without rated matches has no entries', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    const p3 = await seedMember(s, 3);
    expect(await historyOf(s, p3)).toEqual({ ok: true, value: { fresh: false, entries: [] } });
  });

  it('rejects a player who was never a member and an unknown league', async () => {
    const s = await leagueWithTwo();
    const stranger = await seedPlayer(s.deps, 7);
    expect(await historyOf(s, stranger)).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: stranger }),
    });
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await playerRatingHistory(s.deps)(s.ctx, { leagueId, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });
});
