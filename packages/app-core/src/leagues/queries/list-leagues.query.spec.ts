import { describe, expect, it } from 'vitest';
import { createLeague } from '../commands/create-league.command.js';
import { ACTOR_ID, seedPlayer, setup } from '../../testing/use-case-setup.js';
import { removeMember } from '../commands/remove-member.command.js';
import { listLeagues } from './list-leagues.query.js';

describe('listLeagues', () => {
  it('is empty without leagues', async () => {
    const s = setup();
    expect(await listLeagues(s.deps)(s.ctx, undefined)).toEqual({ ok: true, value: [] });
  });

  it('lists every league with the actor role, null when not (or no longer) a member', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const other = await seedPlayer(s.deps, 2);
    await createLeague(s.deps)(s.ctx, { name: 'Mine' });
    await createLeague(s.deps)({ actor: other }, { name: 'Theirs' });
    const result = await listLeagues(s.deps)(s.ctx, undefined);
    expect(result).toMatchObject({
      ok: true,
      value: [
        { name: 'Mine', myRole: 'owner' },
        { name: 'Theirs', myRole: null },
      ],
    });
    if (!result.ok) throw new Error('expected ok');
    await removeMember(s.deps)(s.ctx, { leagueId: result.value[0]?.id ?? '', playerId: ACTOR_ID });
    expect(await listLeagues(s.deps)(s.ctx, undefined)).toMatchObject({
      value: [{ myRole: null }, { myRole: null }],
    });
  });
});
