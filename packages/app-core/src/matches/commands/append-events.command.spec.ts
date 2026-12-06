import type { ScoreEvent } from '@edgepong/contracts';
import type { MatchId } from '@edgepong/domain';
import { describe, expect, it, vi } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { EventId } from '../../shared/ids.js';
import {
  batch,
  commitsTogether,
  eventIdOf,
  holdNextCommit,
  leagueWithTwo,
  OPPONENT_ID,
  points,
  startBo1,
  storedMatch,
} from '../../testing/match-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { appendEvents } from './append-events.command.js';
import { deleteMatch } from './delete-match.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const confirmed = { confirmation: { confirmed: true } } as const;
/** 11:3 for A in a Bo1: B scores first, so the last point finishes the match. */
const elevenThree = (from = 1) => batch(from, [...points('B', 3), ...points('A', 11)]);

const infoLines = (s: Setup) => s.logger.lines.filter((l) => l.level === 'info');

describe('appendEvents: scoring a live match (LV-1, LV-2)', () => {
  it('appends events with gapless seq and returns the folded state', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    s.clock.advance(7);
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 2)) });
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: {
          appended: 2,
          acknowledged: 0,
          view: { status: 'live', state: { current: [2, 0] } },
        },
        events: [],
      },
    });
    await appendEvents(s.deps)(s.ctx, { matchId, events: batch(3, points('B', 1)) });
    const { match, events, history } = await storedMatch(s, matchId);
    expect(events.map((e) => [e.seq, e.eventId])).toEqual([
      [1, events[0]?.eventId],
      [2, eventIdOf(1)],
      [3, eventIdOf(2)],
      [4, eventIdOf(3)],
    ]);
    expect(events[1]).toMatchObject({ recordedAt: s.clock.now(), version: 1 });
    expect(match).toMatchObject({ status: 'live', outcome: null, version: 1 });
    expect(history).toBeUndefined();
    expect(infoLines(s).map((l) => l.event)).toEqual(['league.created', 'match.started']);
  });
});

describe('appendEvents: finishing (LV-9, MT-7)', () => {
  it('rejects the finishing batch without confirmation and writes nothing', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree() });
    expect(r).toEqual({ ok: false, error: appError('CONFIRMATION_REQUIRED') });
    const { match, events, history } = await storedMatch(s, matchId);
    expect(events).toHaveLength(1);
    expect(match).toMatchObject({ status: 'live', version: 1 });
    expect(history).toBeUndefined();
  });

  it('finishes a Bo1 at 11:3 with confirmation: outcome, confirmation, watermark, event and log', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    s.clock.advance(60_000);
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(), ...confirmed });
    if (!r.ok) throw new Error(r.error.code);
    const outcome = { kind: 'played', winner: 'A', games: [[11, 3]] };
    const confirmation = { by: ACTOR_ID, at: s.clock.now() };
    expect(r.value.value).toEqual({
      appended: 14,
      acknowledged: 0,
      view: expect.objectContaining({ status: 'finished', outcome, confirmation }) as unknown,
    });
    expect(r.value.value.view).not.toHaveProperty('state');
    expect(r.value.events).toEqual([{ type: 'MatchFinished', leagueId: s.leagueId, matchId }]);
    const { match, events, history } = await storedMatch(s, matchId);
    // Ended now, a minute after its start (`playedAt`).
    expect(match).toMatchObject({
      status: 'finished',
      outcome,
      confirmation,
      version: 2,
      updatedAt: s.clock.now(),
      playedAt: s.clock.now() - 60_000,
      endedAt: s.clock.now(),
    });
    expect(events.map((e) => e.seq)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(history).toMatchObject({ version: 1 });
    expect(infoLines(s).at(-1)).toEqual({
      level: 'info',
      event: 'match.finished',
      fields: { matchId, leagueId: s.leagueId, status: 'finished', rated: true, appended: 14 },
    });
  });

  it('bumps an existing watermark', async () => {
    const s = await leagueWithTwo();
    const first = await startBo1(s);
    const second = await startBo1(s);
    for (const [i, matchId] of [first, second].entries()) {
      await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(100 * i), ...confirmed });
    }
    expect((await storedMatch(s, second)).history).toMatchObject({ version: 2 });
  });

  it('finishes a friendly match without touching the watermark', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s, s.leagueId, false);
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(), ...confirmed });
    expect(r).toMatchObject({ ok: true, value: { events: [{ type: 'MatchFinished' }] } });
    expect((await storedMatch(s, matchId)).history).toBeUndefined();
    expect(infoLines(s).at(-1)?.fields).toMatchObject({ rated: false });
  });

  it('abandons with reason other: no outcome, no confirmation needed, not rated', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: batch(1, [{ type: 'match.abandoned', reason: 'other' }]),
    });
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: {
          view: { status: 'abandoned', outcome: null, confirmation: null, endedAt: null },
        },
        events: [{ type: 'MatchFinished' }],
      },
    });
    expect((await storedMatch(s, matchId)).history).toBeUndefined();
    expect(infoLines(s).at(-1)?.fields).toMatchObject({ status: 'abandoned' });
  });

  it('abandons with a winner: needs confirmation, stores the outcome, not ratable', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const retired: ScoreEvent[] = [
      ...points('A', 2),
      { type: 'match.abandoned', reason: 'retired', winner: 'A' },
    ];
    const without = await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, retired) });
    expect(without).toEqual({ ok: false, error: appError('CONFIRMATION_REQUIRED') });
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: batch(1, retired),
      ...confirmed,
    });
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: {
          view: {
            status: 'abandoned',
            outcome: { kind: 'retired', winner: 'A', games: [[2, 0]] },
            confirmation: { by: ACTOR_ID },
            endedAt: s.clock.now(),
          },
        },
      },
    });
    expect((await storedMatch(s, matchId)).history).toBeUndefined();
  });

  it('rejects an event after the finish as MATCH_NOT_LIVE', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(), ...confirmed });
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: batch(50, points('A', 1)) });
    expect(r).toEqual({
      ok: false,
      error: appError('MATCH_NOT_LIVE', { matchId, status: 'finished' }),
    });
  });

  it('throws STORAGE_CORRUPTED when a player of the finishing match is missing', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await s.deps.store.commit(ChangeSet.empty.remove('player', OPPONENT_ID, 1));
    await expect(
      appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(), ...confirmed }),
    ).rejects.toMatchObject({
      name: 'StorageError',
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: OPPONENT_ID },
    });
  });
});

describe('appendEvents: idempotency on eventId', () => {
  it('acknowledges a repeated batch: appended 0, nothing written, current view', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const events = batch(1, points('A', 3));
    await appendEvents(s.deps)(s.ctx, { matchId, events });
    const commit = vi.spyOn(s.deps.store, 'commit');
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events });
    expect(r).toMatchObject({
      ok: true,
      value: { value: { appended: 0, acknowledged: 3, view: { state: { current: [3, 0] } } } },
    });
    expect(commit).not.toHaveBeenCalled();
    expect((await storedMatch(s, matchId)).events).toHaveLength(4);
  });

  it('appends only the new events of a mixed batch, in submitted order', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 2)) });
    const [e1, e2] = batch(1, points('A', 2));
    const [e3, e4] = batch(3, [{ type: 'point.won', side: 'B' }, { type: 'let.called' }]);
    if (!e1 || !e2 || !e3 || !e4) throw new Error('fixture');
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: [e2, e3, e1, e4] });
    expect(r).toMatchObject({ ok: true, value: { value: { appended: 2, acknowledged: 2 } } });
    const { events } = await storedMatch(s, matchId);
    expect(events.slice(1).map((e) => [e.seq, e.eventId, e.event.type])).toEqual([
      [2, e1.eventId, 'point.won'],
      [3, e2.eventId, 'point.won'],
      [4, e3.eventId, 'point.won'],
      [5, e4.eventId, 'let.called'],
    ]);
  });

  it('acknowledges a retried finishing batch instead of MATCH_NOT_LIVE', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(), ...confirmed });
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: elevenThree(), ...confirmed });
    expect(r).toMatchObject({
      ok: true,
      value: { value: { appended: 0, acknowledged: 14, view: { status: 'finished' } }, events: [] },
    });
    expect(infoLines(s).filter((l) => l.event === 'match.finished')).toHaveLength(1);
  });

  it('rejects an event id stored for another match as VALIDATION_FAILED and writes nothing', async () => {
    const s = await leagueWithTwo();
    const first = await startBo1(s);
    const second = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId: first, events: batch(1, points('A', 1)) });
    const commit = vi.spyOn(s.deps.store, 'commit');
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId: second,
      events: [...batch(5, points('A', 1)), ...batch(1, points('A', 1))],
    });
    expect(r).toEqual({
      ok: false,
      error: appError('VALIDATION_FAILED', {
        issues: [{ path: 'events.1.eventId', issue: 'duplicate' }],
      }),
    });
    expect(commit).not.toHaveBeenCalled();
    expect((await storedMatch(s, second)).events).toHaveLength(1);
  });

  it('rejects a resent event id whose payload differs from the stored event', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 2)) });
    const commit = vi.spyOn(s.deps.store, 'commit');
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: [...batch(1, points('A', 1)), ...batch(2, points('B', 1))],
    });
    expect(r).toEqual({
      ok: false,
      error: appError('VALIDATION_FAILED', {
        issues: [{ path: 'events.1', issue: 'conflicting-resend' }],
      }),
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it('acknowledges a resent event whose payload has its keys in another order', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const [sent] = batch(1, [{ type: 'point.won', side: 'A' }]);
    if (sent === undefined) throw new Error('fixture');
    await appendEvents(s.deps)(s.ctx, { matchId, events: [sent] });
    const reordered = { eventId: sent.eventId, event: { side: 'A', type: 'point.won' } };
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: [reordered] });
    expect(r).toMatchObject({ ok: true, value: { value: { appended: 0, acknowledged: 1 } } });
  });
});

describe('appendEvents: rejections', () => {
  it('rejects an undo past the start with the index in the submitted batch', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const [point] = batch(1, points('A', 1));
    if (!point) throw new Error('fixture');
    await appendEvents(s.deps)(s.ctx, { matchId, events: [point] });
    const undos = batch(2, [{ type: 'event.undone' }, { type: 'event.undone' }]);
    const r = await appendEvents(s.deps)(s.ctx, { matchId, events: [point, ...undos] });
    expect(r).toEqual({
      ok: false,
      error: appError('EVENT_REJECTED', { reason: 'NOTHING_TO_UNDO', atIndex: 2 }),
    });
    expect((await storedMatch(s, matchId)).events).toHaveLength(2);
  });

  it('rejects a domain-invalid event in the middle of a batch', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const events = batch(1, [
      ...points('A', 1),
      { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ]);
    expect(await appendEvents(s.deps)(s.ctx, { matchId, events })).toEqual({
      ok: false,
      error: appError('EVENT_REJECTED', { reason: 'MATCH_ALREADY_STARTED', atIndex: 1 }),
    });
  });

  it('rejects an event without its required fields as VALIDATION_FAILED', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: [{ eventId: eventIdOf(1), event: { type: 'expedite.started' } }],
    });
    expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
  });

  it('rejects an unknown match and a deleted one', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const ghost = '00000000-0009-7000-8000-000000000009';
    expect(
      await appendEvents(s.deps)(s.ctx, { matchId: ghost, events: batch(1, points('A', 1)) }),
    ).toEqual({ ok: false, error: appError('MATCH_NOT_FOUND', { matchId: ghost }) });
    const match = (await storedMatch(s, matchId)).match;
    if (match === undefined) throw new Error('fixture');
    const { version, ...fields } = match;
    await s.deps.store.commit(ChangeSet.empty.put('match', { ...fields, deletedAt: 1 }, version));
    expect(
      await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 1)) }),
    ).toEqual({ ok: false, error: appError('MATCH_DELETED', { matchId }) });
  });

  it('throws STORAGE_CORRUPTED when the stored log itself does not fold', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const now = s.clock.now();
    const bad = {
      id: '00000000-eeee-7000-8000-000000000001',
      matchId: matchId as MatchId,
      seq: 2,
      eventId: '00000000-eeee-7000-8000-000000000002' as EventId,
      event: { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
      recordedAt: now,
      createdAt: now,
      updatedAt: now,
    } as const;
    await s.deps.store.commit(ChangeSet.empty.put('matchEvent', bad, null));
    await expect(
      appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 1)) }),
    ).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'matchEvent', id: matchId },
    });
  });
});

describe('appendEvents: concurrent writers (no retry in the core)', () => {
  it.each([
    ['the first finish of the league', 0],
    ['a later finish', 1],
  ])(
    'two finishes in one league from one snapshot: the second conflicts on leagueHistory (%s)',
    async (_n, earlier) => {
      const s = await leagueWithTwo();
      for (let i = 0; i < earlier; i += 1) {
        const m = await startBo1(s);
        await appendEvents(s.deps)(s.ctx, { matchId: m, events: elevenThree(500), ...confirmed });
      }
      const [m1, m2] = [await startBo1(s), await startBo1(s)];
      const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
      const [r1, r2] = await Promise.all([
        appendEvents(deps)(s.ctx, { matchId: m1, events: elevenThree(100), ...confirmed }),
        appendEvents(deps)(s.ctx, { matchId: m2, events: elevenThree(200), ...confirmed }),
      ]);
      expect(r1.ok).toBe(true);
      expect(r2).toEqual({
        ok: false,
        error: appError('CONCURRENT_MODIFICATION', {
          conflicts: [{ kind: 'leagueHistory', id: s.leagueId }],
        }),
      });
      expect((await storedMatch(s, m2)).match).toMatchObject({ status: 'live', version: 1 });
      expect((await storedMatch(s, m2)).events).toHaveLength(1);
      expect((await storedMatch(s, m1)).history).toMatchObject({ version: earlier + 1 });
    },
  );

  it('two batches on one match from one snapshot: the second conflicts on the event seq', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [r1, r2] = await Promise.all([
      appendEvents(deps)(s.ctx, { matchId, events: batch(1, points('A', 1)) }),
      appendEvents(deps)(s.ctx, { matchId, events: batch(2, points('B', 1)) }),
    ]);
    expect(r1.ok).toBe(true);
    expect(r2).toMatchObject({
      ok: false,
      error: { code: 'CONCURRENT_MODIFICATION', details: { conflicts: [{ kind: 'matchEvent' }] } },
    });
  });
});

describe('appendEvents: races with a delete (LV-2, MT-4)', () => {
  it('a delete that commits between the read and the commit makes an in-progress batch conflict', async () => {
    const s = await leagueWithTwo();
    const matchId = await startBo1(s);
    const held = holdNextCommit(s.deps.store);
    const appended = appendEvents({ ...s.deps, store: held.store })(s.ctx, {
      matchId,
      events: batch(1, points('A', 2)),
    });
    await held.committing;
    expect((await deleteMatch(s.deps)(s.ctx, { matchId })).ok).toBe(true);
    held.release();
    expect(await appended).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', { conflicts: [{ kind: 'match', id: matchId }] }),
    });
    expect((await storedMatch(s, matchId)).events).toHaveLength(1);
  });
});
