import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { leagueWithTwo, recordJ3, startBo1 } from '../../testing/match-fixtures.js';
import { deleteMatch } from './delete-match.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const stored = (s: Setup, matchId: string) =>
  s.deps.store.read(async (tx) => ({
    match: await tx.get('match', matchId),
    history: await tx.get('leagueHistory', s.leagueId),
  }));

describe('deleteMatch (MT-4)', () => {
  it('sets deletedAt on a rated match, bumps the watermark, reports and logs', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    s.clock.advance(5);
    const r = await deleteMatch(s.deps)(s.ctx, { matchId });
    expect(r).toEqual({
      ok: true,
      value: {
        value: undefined,
        events: [{ type: 'MatchDeleted', leagueId: s.leagueId, matchId }],
      },
    });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ deletedAt: s.clock.now(), updatedAt: s.clock.now(), version: 2 });
    expect(history).toMatchObject({ version: 2 });
    expect(s.logger.lines.filter((l) => l.level === 'info').at(-1)).toEqual({
      level: 'info',
      event: 'match.deleted',
      fields: { matchId, leagueId: s.leagueId },
    });
  });

  it('deletes a live match started by mistake without touching the watermark', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const r = await deleteMatch(s.deps)(s.ctx, { matchId });
    expect(r).toMatchObject({ ok: true, value: { events: [{ type: 'MatchDeleted' }] } });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ status: 'live', deletedAt: s.clock.now() });
    expect(history).toBeUndefined();
  });

  it('deletes a friendly match without touching the watermark', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s, { rated: false });
    await deleteMatch(s.deps)(s.ctx, { matchId });
    expect((await stored(s, matchId)).history).toBeUndefined();
  });

  it('rejects a second delete as MATCH_DELETED and writes nothing', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    await deleteMatch(s.deps)(s.ctx, { matchId });
    expect(await deleteMatch(s.deps)(s.ctx, { matchId })).toEqual({
      ok: false,
      error: appError('MATCH_DELETED', { matchId }),
    });
    expect((await stored(s, matchId)).match).toMatchObject({ version: 2 });
  });

  it('rejects an unknown match', async () => {
    const s = await leagueWithTwo();
    const matchId = '00000000-0009-7000-8000-000000000009';
    expect(await deleteMatch(s.deps)(s.ctx, { matchId })).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FOUND', { matchId }),
    });
  });
});
