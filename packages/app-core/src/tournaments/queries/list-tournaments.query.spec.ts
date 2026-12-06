import { describe, expect, it } from 'vitest';
import { createLeague } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { seedLinkedMatch } from '../../testing/linked-matches.js';
import { BO1, leagueWithTwo, OPPONENT_ID } from '../../testing/match-fixtures.js';
import { draftWith, drawDirectly } from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { listTournaments } from './list-tournaments.query.js';

describe('listTournaments', () => {
  it('lists the summaries of one league only, in creation order', async () => {
    const s = await leagueWithTwo();
    const first = await draftWith(s, []);
    const second = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    await drawDirectly(s.deps, second, [ACTOR_ID, OPPONENT_ID]);
    const other = await createLeague(s.deps)(s.ctx, { name: 'Other' });
    if (!other.ok) throw new Error(other.error.code);
    await draftWith({ ...s, leagueId: other.value.value.id as typeof s.leagueId }, []);

    const result = await listTournaments(s.deps)(s.ctx, { leagueId: s.leagueId });
    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: first,
          leagueId: s.leagueId,
          name: 'Cup',
          startsOn: null,
          endsOn: null,
          rated: true,
          status: 'draft',
          complete: false,
          version: '1.0',
        },
        expect.objectContaining({ id: second, status: 'drawn', complete: false, version: '4.0' }),
      ],
    });
  });

  it('marks a drawn tournament complete when its projection is', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    await drawDirectly(s.deps, tournamentId, [ACTOR_ID, OPPONENT_ID]);
    await seedLinkedMatch(s.deps, {
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      rules: BO1,
      rated: true,
      link: { tournamentId, fixtureId: 'ko-r1-m1' },
      now: s.clock.now(),
      outcome: { kind: 'walkover', winner: 'B' },
    });
    expect(await listTournaments(s.deps)(s.ctx, { leagueId: s.leagueId })).toMatchObject({
      ok: true,
      value: [{ id: tournamentId, complete: true, version: '4.1' }],
    });
  });

  it('lists nothing for a league without tournaments', async () => {
    const s = await leagueWithTwo();
    expect(await listTournaments(s.deps)(s.ctx, { leagueId: s.leagueId })).toEqual({
      ok: true,
      value: [],
    });
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await listTournaments(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });
});
