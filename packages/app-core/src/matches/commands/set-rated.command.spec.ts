import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { leagueWithTwo, recordJ3, startBo1 } from '../../testing/match-fixtures.js';
import { deleteMatch } from './delete-match.command.js';
import { setRated } from './set-rated.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const stored = (s: Setup, matchId: string) =>
  s.deps.store.read(async (tx) => ({
    match: await tx.get('match', matchId),
    history: await tx.get('leagueHistory', s.leagueId),
  }));

describe('setRated (MT-3)', () => {
  it('makes a friendly match rated: bumps the watermark and reports MatchRatedChanged', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s, { rated: false });
    const lines = s.logger.lines.length;
    const r = await setRated(s.deps)(s.ctx, { matchId, rated: true });
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: { id: matchId, rated: true },
        events: [{ type: 'MatchRatedChanged', leagueId: s.leagueId, matchId }],
      },
    });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ rated: true, version: 2 });
    expect(history).toMatchObject({ version: 1 });
    expect(s.logger.lines.slice(lines).map((l) => l.event)).toEqual(['usecase.completed']);
  });

  it('makes a rated match friendly: bumps the watermark', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    await setRated(s.deps)(s.ctx, { matchId, rated: false });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ rated: false });
    expect(history).toMatchObject({ version: 2 });
  });

  it('rated → rated writes nothing and reports nothing', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const r = await setRated(s.deps)(s.ctx, { matchId, rated: true });
    expect(r).toMatchObject({ ok: true, value: { value: { rated: true }, events: [] } });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ version: 1 });
    expect(history).toMatchObject({ version: 1 });
  });

  it('toggles a match that does not count (walkover) without touching the watermark', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s, { rated: false, outcome: { kind: 'walkover', winner: 'A' } });
    const r = await setRated(s.deps)(s.ctx, { matchId, rated: true });
    expect(r).toMatchObject({ ok: true, value: { events: [{ type: 'MatchRatedChanged' }] } });
    expect((await stored(s, matchId)).history).toBeUndefined();
  });

  it('toggles a live match: its view keeps the folded state', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const r = await setRated(s.deps)(s.ctx, { matchId, rated: false });
    expect(r).toMatchObject({
      ok: true,
      value: { value: { rated: false, status: 'live', state: { status: 'in-progress' } } },
    });
    expect((await stored(s, matchId)).history).toBeUndefined();
  });

  it('rejects a deleted match and an unknown one', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    await deleteMatch(s.deps)(s.ctx, { matchId });
    expect(await setRated(s.deps)(s.ctx, { matchId, rated: false })).toEqual({
      ok: false,
      error: appError('MATCH_DELETED', { matchId }),
    });
    const unknown = '00000000-0009-7000-8000-000000000009';
    expect(await setRated(s.deps)(s.ctx, { matchId: unknown, rated: false })).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FOUND', { matchId: unknown }),
    });
  });
});
