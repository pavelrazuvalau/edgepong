import type { ScoreEvent } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import {
  batch,
  commitsTogether,
  J3_OUTCOME,
  leagueWithTwo,
  points,
  recordJ3,
  startBo1,
  storedMatch,
} from '../../testing/match-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { appendEvents } from './append-events.command.js';
import { correctResult } from './correct-result.command.js';
import { deleteMatch } from './delete-match.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const confirmed = { confirmation: { confirmed: true } } as const;
const walkover = { kind: 'walkover', winner: 'B' } as const;
const threeNil = {
  kind: 'played',
  winner: 'A',
  games: [
    [11, 7],
    [11, 9],
    [11, 5],
  ],
} as const;
const REASON = 'Scores swapped by mistake';

const correct = (s: Setup, matchId: string, outcome: unknown, patch: object = confirmed) =>
  correctResult(s.deps)(s.ctx, { matchId, outcome, reason: REASON, ...patch });
/** A live Bo1 finished 11:3 for A (rated, so the watermark is at 1). */
async function finishedLive(s: Setup, rated = true): Promise<string> {
  const matchId = await startBo1(s, s.leagueId, rated);
  const events = batch(1, [...points('B', 3), ...points('A', 11)]);
  const r = await appendEvents(s.deps)(s.ctx, { matchId, events, ...confirmed });
  if (!r.ok) throw new Error(r.error.code);
  return matchId;
}

describe('correctResult: an after-the-fact match (MT-4)', () => {
  it('replaces the outcome, re-confirms, bumps the watermark, reports and logs without the reason', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const endedAt = s.clock.now();
    s.clock.advance(30);
    const r = await correct(s, matchId, threeNil);
    if (!r.ok) throw new Error(r.error.code);
    const confirmation = { by: ACTOR_ID, at: s.clock.now() };
    // The end time stays: a correction changes the result, not when the match was played.
    expect(r.value.value).toMatchObject({
      outcome: threeNil,
      status: 'finished',
      confirmation,
      endedAt,
    });
    expect(r.value.events).toEqual([{ type: 'MatchCorrected', leagueId: s.leagueId, matchId }]);
    const { match, events, history } = await storedMatch(s, matchId);
    expect(match).toMatchObject({
      outcome: threeNil,
      confirmation,
      version: 2,
      updatedAt: s.clock.now(),
    });
    expect(events).toEqual([]);
    expect(history).toMatchObject({ version: 2 });
    const info = s.logger.lines.filter((l) => l.level === 'info').at(-1);
    expect(info).toEqual({
      level: 'info',
      event: 'match.corrected',
      fields: { matchId, leagueId: s.leagueId, outcomeKind: 'played' },
    });
    expect(JSON.stringify(s.logger.lines)).not.toContain(REASON);
  });

  it('bumps the watermark when the match becomes ratable (walkover → played)', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s, { outcome: walkover });
    await correct(s, matchId, J3_OUTCOME);
    expect((await storedMatch(s, matchId)).history).toMatchObject({ version: 1 });
  });

  it('does not touch the watermark for a friendly match', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s, { rated: false });
    const r = await correct(s, matchId, walkover);
    expect(r).toMatchObject({ ok: true, value: { events: [{ type: 'MatchCorrected' }] } });
    expect((await storedMatch(s, matchId)).history).toBeUndefined();
  });

  it('judges the outcome against the match rules: RESULT_INVALID, nothing written', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const r = await correct(s, matchId, { kind: 'played', winner: 'A', games: [[11, 10]] });
    expect(r).toEqual({
      ok: false,
      error: appError('RESULT_INVALID', { game: 0, problem: 'margin' }),
    });
    expect((await storedMatch(s, matchId)).match).toMatchObject({
      outcome: J3_OUTCOME,
      version: 1,
    });
  });

  it('requires the MT-7 confirmation', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    expect(await correct(s, matchId, walkover, {})).toEqual({
      ok: false,
      error: appError('CONFIRMATION_REQUIRED'),
    });
  });

  it('needs no reason: an after-the-fact match has no log to keep one in (M1)', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const r = await correctResult(s.deps)(s.ctx, { matchId, outcome: walkover, ...confirmed });
    expect(r).toMatchObject({ ok: true, value: { value: { outcome: walkover } } });
  });

  it('rejects a deleted match and an unknown one', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    await deleteMatch(s.deps)(s.ctx, { matchId });
    expect(await correct(s, matchId, walkover)).toEqual({
      ok: false,
      error: appError('MATCH_DELETED', { matchId }),
    });
    const unknown = '00000000-0009-7000-8000-000000000009';
    expect(await correct(s, unknown, walkover)).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FOUND', { matchId: unknown }),
    });
  });
});

describe('correctResult: a live-mode match (MT-4, ADR-0006)', () => {
  it('rejects a match still live as MATCH_NOT_FINISHED', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    expect(await correct(s, matchId, walkover)).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FINISHED', { matchId, status: 'live' }),
    });
  });

  it('needs a reason: it is kept in the log with result.corrected (VALIDATION_FAILED, nothing written)', async () => {
    const s = await leagueWithTwo();
    const matchId = await finishedLive(s);
    const r = await correctResult(s.deps)(s.ctx, { matchId, outcome: walkover, ...confirmed });
    expect(r).toEqual({
      ok: false,
      error: appError('VALIDATION_FAILED', { issues: [{ path: 'reason', issue: 'invalid_type' }] }),
    });
    expect((await storedMatch(s, matchId)).match).toMatchObject({ version: 2 });
  });

  it('corrects a finished live match to a walkover: unrated, log keeps the points plus result.corrected, watermark bumped', async () => {
    const s = await leagueWithTwo();
    const matchId = await finishedLive(s);
    expect((await storedMatch(s, matchId)).history).toMatchObject({ version: 1 });
    const endedAt = s.clock.now();
    s.clock.advance(500);
    const r = await correct(s, matchId, walkover);
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: { status: 'finished', outcome: walkover },
        events: [{ type: 'MatchCorrected', leagueId: s.leagueId, matchId }],
      },
    });
    const { match, events, history } = await storedMatch(s, matchId);
    expect(match).toMatchObject({
      status: 'finished',
      outcome: walkover,
      rated: true,
      version: 3,
      endedAt,
    });
    expect(events.map((e) => e.seq)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(events.slice(1, 15).every((e) => e.event.type === 'point.won')).toBe(true);
    const corrected: ScoreEvent = { type: 'result.corrected', outcome: walkover, reason: REASON };
    expect(events[15]).toMatchObject({ seq: 16, event: corrected, recordedAt: s.clock.now() });
    expect(history).toMatchObject({ version: 2 });
  });

  it('gives an abandoned match without an outcome one, confirmed (R3)', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: batch(1, [{ type: 'match.abandoned', reason: 'other' }]),
    });
    expect(await correct(s, matchId, walkover, {})).toEqual({
      ok: false,
      error: appError('CONFIRMATION_REQUIRED'),
    });
    const played = { kind: 'played', winner: 'B', games: [[5, 11]] };
    const abandonedAt = s.clock.now();
    s.clock.advance(500);
    const r = await correct(s, matchId, played);
    // It had no outcome, so no end time: the correction gives both — the end is when it was abandoned.
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: {
          status: 'finished',
          outcome: played,
          confirmation: { by: ACTOR_ID },
          endedAt: abandonedAt,
        },
      },
    });
    expect((await storedMatch(s, matchId)).history).toMatchObject({ version: 1 });
  });

  it('may be corrected again: each correction is a new event', async () => {
    const s = await leagueWithTwo();
    const matchId = await finishedLive(s, false);
    await correct(s, matchId, walkover);
    const again = { kind: 'walkover', winner: 'A' };
    expect(await correct(s, matchId, again)).toMatchObject({
      ok: true,
      value: { value: { outcome: again } },
    });
    const { events, history } = await storedMatch(s, matchId);
    expect(events.map((e) => e.event.type).slice(-2)).toEqual([
      'result.corrected',
      'result.corrected',
    ]);
    expect(history).toBeUndefined();
  });

  it('throws STORAGE_CORRUPTED, not EVENT_REJECTED, when the stored log does not take the correction', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    // Corrupt data: a finished live-mode match with no log at all (startMatch writes match.started with it).
    const { match } = await storedMatch(s, matchId);
    if (match === undefined) throw new Error('recordJ3 stored no match');
    const { version, ...fields } = match;
    await s.deps.store.commit(ChangeSet.empty.put('match', { ...fields, mode: 'live' }, version));
    await expect(correct(s, matchId, threeNil)).rejects.toMatchObject({
      name: 'StorageError',
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'matchEvent', id: matchId, reason: 'MATCH_NOT_STARTED' },
    });
    expect(await storedMatch(s, matchId)).toMatchObject({ match: { version: 2 }, events: [] });
  });
});

describe('correctResult: races', () => {
  it('two corrections from one snapshot: the second is CONCURRENT_MODIFICATION', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [first, second] = await Promise.all([
      correctResult(deps)(s.ctx, { matchId, outcome: walkover, reason: REASON, ...confirmed }),
      correctResult(deps)(s.ctx, { matchId, outcome: threeNil, reason: REASON, ...confirmed }),
    ]);
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, error: { code: 'CONCURRENT_MODIFICATION' } });
    expect((await storedMatch(s, matchId)).match).toMatchObject({ outcome: walkover, version: 2 });
  });
});
