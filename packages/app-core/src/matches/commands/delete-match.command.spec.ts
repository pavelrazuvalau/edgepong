import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import {
  commitsTogether,
  leagueWithTwo,
  recordJ3,
  startBo1,
} from '../../testing/match-fixtures.js';
import { correctResult } from './correct-result.command.js';
import { deleteMatch } from './delete-match.command.js';
import { setRated } from './set-rated.command.js';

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

describe('deleteMatch: a walkover (rated, not ratable)', () => {
  it('deletes it without touching the watermark', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s, { outcome: { kind: 'walkover', winner: 'A' } });
    const before = (await stored(s, matchId)).history;
    expect((await deleteMatch(s.deps)(s.ctx, { matchId })).ok).toBe(true);
    const after = await stored(s, matchId);
    expect(after.match).toMatchObject({ rated: true, deletedAt: expect.any(Number) as unknown });
    expect(after.history).toEqual(before);
  });
});

describe('deleteMatch: races (no retry in the core)', () => {
  const together = (s: Setup) => ({ ...s.deps, store: commitsTogether(s.deps.store, 2) });
  const confirmed = { confirmation: { confirmed: true } } as const;

  it('a delete and a correction from one snapshot: the first commit wins, the second conflicts', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const deps = together(s);
    const [deleted, corrected] = await Promise.all([
      deleteMatch(deps)(s.ctx, { matchId }),
      correctResult(deps)(s.ctx, {
        matchId,
        outcome: { kind: 'walkover', winner: 'B' },
        ...confirmed,
      }),
    ]);
    expect(deleted.ok).toBe(true);
    expect(corrected).toMatchObject({ ok: false, error: { code: 'CONCURRENT_MODIFICATION' } });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ outcome: { kind: 'played' }, version: 2 });
    expect(match?.deletedAt).not.toBeNull();
    expect(history).toMatchObject({ version: 2 });
  });

  it('a setRated and a delete from one snapshot: one commit wins, the other conflicts', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const deps = together(s);
    const [unrated, deleted] = await Promise.all([
      setRated(deps)(s.ctx, { matchId, rated: false }),
      deleteMatch(deps)(s.ctx, { matchId }),
    ]);
    // The commits run in arrival order: the delete reads less and arrives first.
    expect(deleted.ok).toBe(true);
    expect(unrated).toMatchObject({ ok: false, error: { code: 'CONCURRENT_MODIFICATION' } });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ rated: true, version: 2 });
    expect(match?.deletedAt).not.toBeNull();
    expect(history).toMatchObject({ version: 2 });
  });

  it('two deletes from one snapshot: one wins and the watermark is bumped once', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const deps = together(s);
    const results = await Promise.all([
      deleteMatch(deps)(s.ctx, { matchId }),
      deleteMatch(deps)(s.ctx, { matchId }),
    ]);
    expect(results.map((r) => r.ok)).toEqual([true, false]);
    expect(results[1]).toMatchObject({ ok: false, error: { code: 'CONCURRENT_MODIFICATION' } });
    const { match, history } = await stored(s, matchId);
    expect(match).toMatchObject({ version: 2 });
    expect(history).toMatchObject({ version: 2 });
  });
});
