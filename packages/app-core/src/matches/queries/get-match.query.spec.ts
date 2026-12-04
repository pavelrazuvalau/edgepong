import { describe, expect, it, vi } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import {
  batch,
  J3_OUTCOME,
  leagueWithTwo,
  points,
  recordJ3,
  startBo1,
} from '../../testing/match-fixtures.js';
import { appendEvents } from '../commands/append-events.command.js';
import { deleteMatch } from '../commands/delete-match.command.js';
import { getMatch } from './get-match.query.js';

describe('getMatch (MT-5)', () => {
  it('returns an after-the-fact match without state', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const r = await getMatch(s.deps)(s.ctx, { matchId });
    expect(r).toMatchObject({
      ok: true,
      value: { id: matchId, outcome: J3_OUTCOME, status: 'finished' },
    });
    expect(r.ok && r.value).not.toHaveProperty('state');
  });

  it('returns a live match with the fold of its log, and never commits', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 3)) });
    const commit = vi.spyOn(s.deps.store, 'commit');
    const r = await getMatch(s.deps)(s.ctx, { matchId });
    expect(r).toMatchObject({
      ok: true,
      value: { status: 'live', state: { status: 'in-progress', current: [3, 0] } },
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it('rejects an unknown match (MATCH_NOT_FOUND) and a deleted one (MATCH_DELETED)', async () => {
    const s = await leagueWithTwo();
    const unknown = '00000000-0009-7000-8000-000000000009';
    expect(await getMatch(s.deps)(s.ctx, { matchId: unknown })).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FOUND', { matchId: unknown }),
    });
    const matchId = await recordJ3(s);
    await deleteMatch(s.deps)(s.ctx, { matchId });
    expect(await getMatch(s.deps)(s.ctx, { matchId })).toEqual({
      ok: false,
      error: appError('MATCH_DELETED', { matchId }),
    });
  });
});
