import { describe, expect, it } from 'vitest';
import { appendEvents, matchReader } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { StorageError } from '../../shared/storage-error.js';
import { seedLinkedMatch } from '../../testing/linked-matches.js';
import { batch, BO1, holdNextCommit, OPPONENT_ID, points } from '../../testing/match-fixtures.js';
import {
  KNOCKOUT_PLAN,
  memberId,
  POOL_THEN_FINAL_PLAN,
} from '../../testing/tournament-fixtures.js';
import {
  drawnTournament,
  fixtureOf,
  recordOk,
  startOk,
  tournamentHistoryOf,
  viewOf,
  won,
  type PlaySetup,
} from '../../testing/tournament-play.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { cancelTournament } from './cancel-tournament.command.js';
import { correctFixtureResult } from './correct-fixture-result.command.js';

const THREE = [ACTOR_ID, OPPONENT_ID, memberId(3)];
const FOUR = [...THREE, memberId(4)];
const confirmed = { confirmation: { confirmed: true } } as const;

/** The pool of THREE played: pool-g1-r1-m1 (P1–P3), r2 (P1–P2), r3 (P2–P3) all won by A → final P1 vs P2. */
async function playedPool() {
  const { s, tournamentId } = await drawnTournament(POOL_THEN_FINAL_PLAN, THREE);
  const ids: Record<string, string> = {};
  for (const id of ['pool-g1-r1-m1', 'pool-g1-r2-m1', 'pool-g1-r3-m1']) {
    ids[id] = await recordOk(s, tournamentId, id, won('A'));
  }
  return { s, tournamentId, ids };
}

const correct = (s: PlaySetup, input: Record<string, unknown>) =>
  correctFixtureResult(s.deps)(s.ctx, { reason: 'score typo', ...confirmed, ...input });

const storedMatch = (s: PlaySetup, id: string) => s.deps.store.read((tx) => tx.get('match', id));

const info = (s: PlaySetup, event: string) =>
  s.logger.lines.filter((l) => l.event === event).map((l) => [l.level, l.fields]);

describe('correctFixtureResult (tournaments.correctResult, TR-11)', () => {
  it('applies a group correction that keeps the qualifiers: no void, the started final stays live', async () => {
    const { s, tournamentId, ids } = await playedPool();
    const finalId = await startOk(s, tournamentId, 'final-r1-m1');
    const h = await tournamentHistoryOf(s, tournamentId);
    s.clock.advance(7);

    const r = await correct(s, { tournamentId, fixtureId: 'pool-g1-r1-m1', outcome: won('A', 9) });
    const matchId = ids['pool-g1-r1-m1'] ?? '';
    expect(r).toMatchObject({
      ok: true,
      value: {
        value: { id: matchId, outcome: won('A', 9), confirmation: { by: ACTOR_ID } },
        events: [{ type: 'MatchCorrected', leagueId: s.leagueId, matchId }],
      },
    });
    expect(await storedMatch(s, matchId)).toMatchObject({
      outcome: won('A', 9),
      updatedAt: s.clock.now(),
    });
    expect(await storedMatch(s, finalId)).toMatchObject({ status: 'live' });
    expect(await tournamentHistoryOf(s, tournamentId)).toBe(h + 1);
    expect(fixtureOf(await viewOf(s, tournamentId), 'pool-g1-r1-m1').outcome).toEqual(won('A', 9));
    expect(info(s, 'tournament.corrected')).toEqual([
      ['info', { tournamentId, fixtureId: 'pool-g1-r1-m1', matchId, voidedCount: 0 }],
    ]);
    expect(info(s, 'match.voided')).toEqual([]);
  });

  it('applies a correction that voids nothing although a confirmation list was sent', async () => {
    const { s, tournamentId, ids } = await playedPool();
    const r = await correct(s, {
      tournamentId,
      fixtureId: 'pool-g1-r2-m1',
      outcome: won('A', 1),
      confirmVoided: ['final-r1-m1'],
    });
    expect(r.ok).toBe(true);
    expect(await storedMatch(s, ids['pool-g1-r2-m1'] ?? '')).toMatchObject({
      outcome: won('A', 1),
    });
  });

  it('appends result.corrected with the reason to a live-mode match', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    const matchId = await startOk(s, tournamentId, 'ko-r1-m1');
    const ended = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: batch(1, points('A', 11)),
      ...confirmed,
    });
    expect(ended.ok).toBe(true);

    const r = await correct(s, { tournamentId, fixtureId: 'ko-r1-m1', outcome: won('B', 9) });
    expect(r).toMatchObject({ ok: true, value: { value: { status: 'finished' } } });
    const events = await s.deps.store.read((tx) => matchReader.events(tx, matchId));
    expect(events.at(-1)?.event).toEqual({
      type: 'result.corrected',
      outcome: won('B', 9),
      reason: 'score typo',
    });
    expect(fixtureOf(await viewOf(s, tournamentId), 'ko-r1-m1').outcome).toEqual(won('B', 9));
  });

  it('refuses a fixture whose match is live: MATCH_NOT_FINISHED, nothing written', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    const matchId = await startOk(s, tournamentId, 'ko-r1-m1');
    const h = await tournamentHistoryOf(s, tournamentId);
    expect(await correct(s, { tournamentId, fixtureId: 'ko-r1-m1', outcome: won('A') })).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FINISHED', { matchId, status: 'live' }),
    });
    expect(await tournamentHistoryOf(s, tournamentId)).toBe(h);
  });

  it.each([
    ['an unplayed fixture', { fixtureId: 'ko-r1-m1', reason: 'no-match', status: 'ready' }],
    ['a waiting fixture', { fixtureId: 'ko-r2-m1', reason: 'no-match', status: 'waiting' }],
    ['an unknown fixture', { fixtureId: 'ko-r9-m9', reason: 'unknown-fixture', status: 'unknown' }],
  ] as const)('refuses %s without a match: FIXTURE_NOT_READY', async (_, details) => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    const input = { tournamentId, fixtureId: details.fixtureId, outcome: won('A') };
    expect(await correct(s, input)).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', details),
    });
  });

  it('judges the outcome by the match rules: RESULT_INVALID', async () => {
    const { s, tournamentId, ids } = await playedPool();
    const r = await correct(s, {
      tournamentId,
      fixtureId: 'pool-g1-r1-m1',
      outcome: { kind: 'played', winner: 'A', games: [[11, 10]] },
    });
    expect(r).toMatchObject({ ok: false, error: { code: 'RESULT_INVALID' } });
    expect(await storedMatch(s, ids['pool-g1-r1-m1'] ?? '')).toMatchObject({ outcome: won('A') });
  });

  it('requires the MT-7 confirmation: CONFIRMATION_REQUIRED', async () => {
    const { s, tournamentId } = await playedPool();
    const r = await correctFixtureResult(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'pool-g1-r1-m1',
      outcome: won('A', 9),
      reason: 'typo',
    });
    expect(r).toEqual({ ok: false, error: appError('CONFIRMATION_REQUIRED') });
  });

  it('refuses a cancelled or unknown tournament', async () => {
    const { s, tournamentId } = await playedPool();
    expect((await cancelTournament(s.deps)(s.ctx, { tournamentId })).ok).toBe(true);
    const input = { fixtureId: 'pool-g1-r1-m1', outcome: won('A', 9) };
    expect(await correct(s, { tournamentId, ...input })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId, status: 'cancelled' }),
    });
    const other = '01900000-0000-7000-8000-0000000000ff';
    expect(await correct(s, { tournamentId: other, ...input })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: other }),
    });
  });

  it('rejects an input without a reason: VALIDATION_FAILED', async () => {
    const { s, tournamentId } = await playedPool();
    const r = await correct(s, {
      tournamentId,
      fixtureId: 'pool-g1-r1-m1',
      outcome: won('A', 9),
      reason: undefined,
    });
    expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
  });

  it('warns about started fixtures the draw does not know, and still corrects', async () => {
    const { s, tournamentId } = await playedPool();
    const stray = await seedLinkedMatch(s.deps, {
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      rules: BO1,
      rated: true,
      link: { tournamentId, fixtureId: 'pool-g9-r9-m9' },
      now: s.clock.now(),
    });
    expect(stray.status).toBe('live');
    const r = await correct(s, { tournamentId, fixtureId: 'pool-g1-r1-m1', outcome: won('A', 9) });
    expect(r.ok).toBe(true);
    expect(info(s, 'tournament.correction.ignored_started')).toEqual([
      ['warn', { tournamentId, count: 1 }],
    ]);
  });

  it('throws STORAGE_CORRUPTED when the stored results do not project', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    await recordOk(s, tournamentId, 'ko-r1-m1', won('A'));
    // A final result while ko-r1-m2 has none: no command writes this.
    await seedLinkedMatch(s.deps, {
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      rules: BO1,
      rated: true,
      link: { tournamentId, fixtureId: 'ko-r2-m1' },
      now: s.clock.now(),
      outcome: { kind: 'walkover', winner: 'A' },
    });
    const correcting = correct(s, { tournamentId, fixtureId: 'ko-r1-m1', outcome: won('A', 9) });
    await expect(correcting).rejects.toBeInstanceOf(StorageError);
    await expect(correcting).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: {
        kind: 'tournament',
        id: tournamentId,
        reason: 'FIXTURE_NOT_READY',
        fixtureId: 'ko-r2-m1',
      },
      cause: { name: 'FIXTURE_NOT_READY', details: { fixtureId: 'ko-r2-m1', status: 'waiting' } },
    });
  });

  it('throws STORAGE_CORRUPTED, not EVENT_REJECTED, when the stored log does not take the correction', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    const matchId = await recordOk(s, tournamentId, 'ko-r1-m1', won('A'));
    // Corrupt data: a finished live-mode linked match with no log at all (startMatch writes match.started).
    const match = await storedMatch(s, matchId);
    if (match === undefined) throw new Error('recordOk stored no match');
    const { version, ...fields } = match;
    await s.deps.store.commit(ChangeSet.empty.put('match', { ...fields, mode: 'live' }, version));
    const h = await tournamentHistoryOf(s, tournamentId);
    const correcting = correct(s, { tournamentId, fixtureId: 'ko-r1-m1', outcome: won('A', 9) });
    await expect(correcting).rejects.toBeInstanceOf(StorageError);
    await expect(correcting).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'matchEvent', id: matchId, reason: 'MATCH_NOT_STARTED' },
    });
    expect(await storedMatch(s, matchId)).toMatchObject({
      version: version + 1,
      outcome: won('A'),
    });
    expect(await tournamentHistoryOf(s, tournamentId)).toBe(h);
  });

  it('loses to a result recorded after it read: CONCURRENT_MODIFICATION, nothing written', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    const matchId = await recordOk(s, tournamentId, 'ko-r1-m1', won('A'));
    const held = holdNextCommit(s.deps.store);
    const correcting = correctFixtureResult({ ...s.deps, store: held.store })(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      outcome: won('A', 9),
      reason: 'typo',
      ...confirmed,
    });
    await held.committing;
    await recordOk(s, tournamentId, 'ko-r1-m2', won('A'));
    held.release();
    expect(await correcting).toMatchObject({
      ok: false,
      error: { code: 'CONCURRENT_MODIFICATION' },
    });
    expect(await storedMatch(s, matchId)).toMatchObject({ outcome: won('A'), version: 1 });
  });
});
