import type { MatchId } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { leagueWithTwo, OPPONENT_ID, recordJ3 } from '../../testing/match-fixtures.js';
import {
  insert,
  overwrite,
  refresh,
  removeRecord,
  storedRating,
} from '../../testing/rating-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { ratingEntryId } from '../rating-entry.record.js';
import { ratingStandingId } from '../rating-standing.record.js';
import { verifyRating } from './verify-rating.query.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const verify = (s: Setup) => verifyRating(s.deps)(s.ctx, { leagueId: s.leagueId });
const ok = (s: Setup, mismatches: readonly object[] = []) => ({
  ok: true,
  value: { leagueId: s.leagueId, ok: mismatches.length === 0, mismatches },
});

describe('rating.verify (spec 4a §5.4)', () => {
  it('a refreshed projection has no mismatches', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    expect(await verify(s)).toEqual(ok(s));
  });

  it('a league without history or projection has no mismatches', async () => {
    const s = await leagueWithTwo();
    expect(await verify(s)).toEqual(ok(s));
  });

  it('reports a hand-corrupted standing by id, and writes nothing', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    const id = ratingStandingId(s.leagueId, OPPONENT_ID);
    await overwrite(s.deps.store, 'ratingStanding', id, { rating: 1999 });

    expect(await verify(s)).toEqual(ok(s, [{ level: 2, kind: 'ratingStanding', id }]));
    const { standings } = await storedRating(s);
    expect(standings.find((x) => x.id === id)).toMatchObject({ rating: 1999 });
  });

  it('reports a missing and an extra entry', async () => {
    const s = await leagueWithTwo();
    const matchId = (await recordJ3(s)) as MatchId;
    await refresh(s);
    const missing = ratingEntryId(matchId, ACTOR_ID);
    await removeRecord(s.deps.store, 'ratingEntry', missing);
    const ghost = 'ffffffff-ffff-7000-8000-000000000009' as MatchId;
    const extra = ratingEntryId(ghost, ACTOR_ID);
    await insert(s.deps.store, 'ratingEntry', {
      id: extra,
      leagueId: s.leagueId,
      matchId: ghost,
      playerId: ACTOR_ID,
      before: 1500,
      after: 1500,
      delta: 0,
      k: 40,
      createdAt: 0,
      updatedAt: 0,
    });

    expect(await verify(s)).toEqual(
      ok(s, [
        { level: 2, kind: 'ratingEntry', id: missing },
        { level: 2, kind: 'ratingEntry', id: extra },
      ]),
    );
  });

  it('a stale projection differs from the recompute: the rows and the watermark are reported', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s, { playedAt: 1000 });
    await refresh(s);
    const added = (await recordJ3(s, { playedAt: 2000 })) as MatchId;

    expect(await verify(s)).toEqual(
      ok(s, [
        { level: 2, kind: 'ratingEntry', id: ratingEntryId(added, ACTOR_ID) },
        { level: 2, kind: 'ratingEntry', id: ratingEntryId(added, OPPONENT_ID) },
        { level: 2, kind: 'ratingStanding', id: ratingStandingId(s.leagueId, ACTOR_ID) },
        { level: 2, kind: 'ratingStanding', id: ratingStandingId(s.leagueId, OPPONENT_ID) },
        { level: 2, kind: 'ratingState', id: s.leagueId },
      ]),
    );
  });

  it('a history without any refresh reports the missing watermark', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    const r = await verify(s);
    expect(r).toMatchObject({ ok: true, value: { ok: false } });
    expect(r.ok && r.value.mismatches.at(-1)).toEqual({
      level: 2,
      kind: 'ratingState',
      id: s.leagueId,
    });
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await verifyRating(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });
});
