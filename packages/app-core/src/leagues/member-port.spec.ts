import { describe, expect, it } from 'vitest';
import { addMember } from './commands/add-member.command.js';
import { createLeague } from './commands/create-league.command.js';
import { removeMember } from './commands/remove-member.command.js';
import { memberPort } from './member-port.js';
import { ACTOR_ID, seedPlayer, setup } from '../testing/use-case-setup.js';

describe('memberPort.activeMember', () => {
  it('finds active members only', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const r = await createLeague(s.deps)(s.ctx, { name: 'L' });
    if (!r.ok) throw new Error('setup failed');
    const leagueId = r.value.value.id;
    const p2 = await seedPlayer(s.deps, 2);
    const find = (id: string) =>
      s.deps.store.read((tx) => memberPort.activeMember(tx, leagueId, id));
    expect(await find(ACTOR_ID)).toMatchObject({ role: 'owner' });
    expect(await find(p2)).toBeUndefined();
    await addMember(s.deps)(s.ctx, { leagueId, playerId: p2 });
    expect(await find(p2)).toMatchObject({ role: 'player', playerId: p2 });
    await removeMember(s.deps)(s.ctx, { leagueId, playerId: p2 });
    expect(await find(p2)).toBeUndefined();
  });
});
