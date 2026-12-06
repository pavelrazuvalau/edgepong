import type { ScoreEvent } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import {
  batch,
  BO1,
  leagueWithTwo,
  OPPONENT_ID,
  points,
  recordJ3,
  startBo1,
} from '../../testing/match-fixtures.js';
import { commitVoid, seedLinkedMatch } from '../../testing/linked-matches.js';
import { overwrite } from '../../testing/rating-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { appendEvents } from '../commands/append-events.command.js';
import { correctResult } from '../commands/correct-result.command.js';
import { deleteMatch } from '../commands/delete-match.command.js';
import { verifyMatches } from './verify-matches.query.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const verify = (s: Setup) => verifyMatches(s.deps)(s.ctx, { leagueId: s.leagueId });
const result = (s: Setup, mismatches: readonly object[] = []) => ({
  ok: true,
  value: { leagueId: s.leagueId, ok: mismatches.length === 0, fresh: true, mismatches },
});

/**
 * A live Bo1 match won 11:0 by A, confirmed; returns its id. Its event ids are `eventIdOf(from)` onwards
 * (11 of them): event ids are unique across matches.
 */
async function finishedLive(s: Setup, from = 1): Promise<string> {
  const matchId = await startBo1(s);
  const events = batch(from, points('A', 11));
  const r = await appendEvents(s.deps)(s.ctx, {
    matchId,
    events,
    confirmation: { confirmed: true },
  });
  if (!r.ok) throw new Error(`finishedLive: ${r.error.code}`);
  return matchId;
}

/** A live Bo1 match abandoned by `abandon` after A's two points; returns its id. */
async function abandonedLive(s: Setup, from: number, abandon: ScoreEvent): Promise<string> {
  const matchId = await startBo1(s);
  const events = batch(from, [...points('A', 2), abandon]);
  const r = await appendEvents(s.deps)(s.ctx, {
    matchId,
    events,
    confirmation: { confirmed: true },
  });
  if (!r.ok) throw new Error(`abandonedLive: ${r.error.code}`);
  return matchId;
}

describe('matches.verify (spec 4a §5.4)', () => {
  it('live matches in progress, finished, corrected and deleted, and after-the-fact ones, all match', async () => {
    const s = await leagueWithTwo();
    const inPlay = await startBo1(s);
    await appendEvents(s.deps)(s.ctx, { matchId: inPlay, events: batch(1000, points('B', 3)) });
    await finishedLive(s, 1);
    const corrected = await finishedLive(s, 20);
    const fixed = await correctResult(s.deps)(s.ctx, {
      matchId: corrected,
      outcome: { kind: 'walkover', winner: 'B' },
      reason: 'wrong player',
      confirmation: { confirmed: true },
    });
    expect(fixed.ok).toBe(true);
    const deleted = await startBo1(s);
    await deleteMatch(s.deps)(s.ctx, { matchId: deleted });
    await recordJ3(s);

    expect(await verify(s)).toEqual(result(s));
  });

  it('abandoned live matches — retired, disqualified, and without an outcome — all match', async () => {
    const s = await leagueWithTwo();
    await abandonedLive(s, 1, { type: 'match.abandoned', reason: 'retired', winner: 'A' });
    await abandonedLive(s, 10, { type: 'match.abandoned', reason: 'disqualified', winner: 'B' });
    const noOutcome = await abandonedLive(s, 20, { type: 'match.abandoned', reason: 'other' });
    expect(await s.deps.store.read((tx) => tx.get('match', noOutcome))).toMatchObject({
      status: 'abandoned',
      outcome: null,
    });

    expect(await verify(s)).toEqual(result(s));
  });

  it('reports an abandoned live match whose stored outcome differs from its log', async () => {
    const s = await leagueWithTwo();
    const retired = await abandonedLive(s, 1, {
      type: 'match.abandoned',
      reason: 'retired',
      winner: 'A',
    });
    const noOutcome = await abandonedLive(s, 10, { type: 'match.abandoned', reason: 'other' });
    await overwrite(s.deps.store, 'match', retired, {
      outcome: { kind: 'retired', winner: 'B', games: [[2, 0]] },
    });
    await overwrite(s.deps.store, 'match', noOutcome, {
      outcome: { kind: 'disqualified', winner: 'A', games: [[2, 0]] },
      endedAt: 1,
    });

    expect(await verify(s)).toEqual(
      result(
        s,
        [retired, noOutcome].map((id) => ({ level: 1, kind: 'match', id })),
      ),
    );
  });

  it('voided live matches — voided while live or after they finished — compare only their outcome', async () => {
    const s = await leagueWithTwo();
    const seed = (fixtureId: string) =>
      seedLinkedMatch(s.deps, {
        leagueId: s.leagueId,
        a: ACTOR_ID,
        b: OPPONENT_ID,
        rules: BO1,
        rated: true,
        link: { tournamentId: '00000000-0009-7000-8000-00000000000a', fixtureId },
        now: s.clock.now(),
      });
    const inPlay = (await seed('g-1')).id;
    await appendEvents(s.deps)(s.ctx, { matchId: inPlay, events: batch(1, points('A', 2)) });
    const finished = (await seed('g-2')).id;
    const done = { matchId: finished, events: batch(10, points('A', 11)) };
    await appendEvents(s.deps)(s.ctx, { ...done, confirmation: { confirmed: true } });
    const corrupted = (await seed('g-3')).id;
    const ended = { matchId: corrupted, events: batch(30, points('A', 11)) };
    await appendEvents(s.deps)(s.ctx, { ...ended, confirmation: { confirmed: true } });
    for (const id of [inPlay, finished, corrupted]) await commitVoid(s.deps, id, s.clock.now());
    await overwrite(s.deps.store, 'match', corrupted, {
      outcome: { kind: 'played', winner: 'B', games: [[0, 11]] },
    });

    expect(await verify(s)).toEqual(result(s, [{ level: 1, kind: 'match', id: corrupted }]));
  });

  it('a league without matches has no mismatches', async () => {
    const s = await leagueWithTwo();
    expect(await verify(s)).toEqual(result(s));
  });

  it('reports a corrupted live outcome as a level 1 mismatch, and writes nothing', async () => {
    const s = await leagueWithTwo();
    const matchId = await finishedLive(s, 1);
    await finishedLive(s, 20);
    await overwrite(s.deps.store, 'match', matchId, {
      outcome: { kind: 'played', winner: 'B', games: [[0, 11]] },
    });

    expect(await verify(s)).toEqual(result(s, [{ level: 1, kind: 'match', id: matchId }]));
    const stored = await s.deps.store.read((tx) => tx.get('match', matchId));
    expect(stored?.outcome).toMatchObject({ winner: 'B' });
  });

  it('reports a corrupted status', async () => {
    const s = await leagueWithTwo();
    const matchId = await finishedLive(s);
    await overwrite(s.deps.store, 'match', matchId, { status: 'abandoned' });
    expect(await verify(s)).toEqual(result(s, [{ level: 1, kind: 'match', id: matchId }]));
  });

  it('reports a finished live match stored as still live', async () => {
    const s = await leagueWithTwo();
    const matchId = await finishedLive(s);
    await overwrite(s.deps.store, 'match', matchId, {
      status: 'live',
      outcome: null,
      endedAt: null,
    });
    expect(await verify(s)).toEqual(result(s, [{ level: 1, kind: 'match', id: matchId }]));
  });

  it('a live match whose log does not fold is STORAGE_CORRUPTED (level 0 is broken)', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    // An after-the-fact match turned live has no event log at all.
    await overwrite(s.deps.store, 'match', matchId, { mode: 'live' });
    await expect(verify(s)).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'matchEvent', id: matchId },
    });
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await verifyMatches(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });
});
