import { describe, expect, it } from 'vitest';
import { appendEvents } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import { batch, holdNextCommit, OPPONENT_ID, points } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  KNOCKOUT_PLAN,
  leagueWith,
  memberId,
  POOL_THEN_FINAL_PLAN,
} from '../../testing/tournament-fixtures.js';
import {
  drawnTournament,
  fixtureOf,
  leagueHistoryOf,
  playerOf,
  recordOk,
  startOk,
  viewOf,
  won,
  type PlaySetup,
} from '../../testing/tournament-play.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { startFixtureMatch } from './start-fixture-match.command.js';
import { voidFixtureMatch } from './void-fixture-match.command.js';
import { withdrawEntry } from './withdraw-entry.command.js';

const FOUR = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];

const withdraw = (s: PlaySetup, tournamentId: string, playerId: string) =>
  withdrawEntry(s.deps)(s.ctx, { tournamentId, playerId });

const storedMatches = (s: PlaySetup, tournamentId: string) =>
  s.deps.store.read((tx) => tx.byIndex('match', 'byTournament', tournamentId));

describe('withdrawEntry (tournaments.withdraw, TR-10, spec 4b §5.4)', () => {
  it('withdraws an entry: its remaining group fixtures are derived walkovers, never rated', async () => {
    const { s, tournamentId } = await drawnTournament(POOL_THEN_FINAL_PLAN, FOUR);
    // Round 1: P2–P4 and P1–P3, won by A.
    await recordOk(s, tournamentId, 'pool-g1-r1-m1', won('A'));
    await recordOk(s, tournamentId, 'pool-g1-r1-m2', won('A'));
    const before = await viewOf(s, tournamentId);
    const leagueBefore = await leagueHistoryOf(s);
    s.clock.advance(9);

    const r = await withdraw(s, tournamentId, memberId(4));
    expect(r).toMatchObject({ ok: true, value: { events: [] } });
    const v = await viewOf(s, tournamentId);
    expect(r.ok && r.value.value).toEqual(v);
    expect(v.version).not.toBe(before.version);
    expect(v.entries.find((e) => e.playerId === memberId(4))).toMatchObject({ withdrawn: true });
    // P3–P4 and P1–P4 are walkovers for the other side; the played P2–P4 stays as played.
    for (const id of ['pool-g1-r2-m1', 'pool-g1-r3-m1']) {
      expect(fixtureOf(v, id)).toMatchObject({
        status: 'done',
        outcome: { kind: 'walkover', winner: 'A' },
        derived: true,
        matchId: null,
      });
    }
    expect(fixtureOf(v, 'pool-g1-r1-m1')).toMatchObject({ outcome: won('A'), derived: false });
    expect(v.stages[0]?.pending).toEqual(['pool-g1-r2-m2', 'pool-g1-r3-m2']);
    // A derived walkover is no match: nothing stored, the rating watermark unmoved.
    expect(await storedMatches(s, tournamentId)).toHaveLength(2);
    expect(await leagueHistoryOf(s)).toBe(leagueBefore);
    const entry = await s.deps.store.read(
      async (tx) =>
        (await tx.byIndex('tournamentEntry', 'byTournamentPlayer', [tournamentId, memberId(4)]))[0],
    );
    expect(entry).toMatchObject({ withdrawnAt: s.clock.now(), updatedAt: s.clock.now() });
    expect(s.logger.lines.filter((l) => l.event === 'tournament.withdrawal')).toEqual([
      {
        level: 'info',
        event: 'tournament.withdrawal',
        fields: { tournamentId, playerId: memberId(4) },
      },
    ]);
  });

  it('refuses a second withdrawal: ALREADY_WITHDRAWN', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    expect((await withdraw(s, tournamentId, memberId(3))).ok).toBe(true);
    const version = (await viewOf(s, tournamentId)).version;
    expect(await withdraw(s, tournamentId, memberId(3))).toEqual({
      ok: false,
      error: appError('ALREADY_WITHDRAWN', { tournamentId, playerId: memberId(3) }),
    });
    expect((await viewOf(s, tournamentId)).version).toBe(version);
  });

  it('refuses a player who is not entered: NOT_ENTERED', async () => {
    const s = await leagueWith(5);
    const tournamentId = await draftWith(s, FOUR, KNOCKOUT_PLAN);
    await drawDirectly(s.deps, tournamentId, FOUR);
    expect(await withdraw(s, tournamentId, memberId(5))).toEqual({
      ok: false,
      error: appError('NOT_ENTERED', { tournamentId, playerId: memberId(5) }),
    });
  });

  it('refuses a draft or an unknown tournament', async () => {
    const s = await leagueWith(4);
    const tournamentId = await draftWith(s, FOUR, KNOCKOUT_PLAN);
    expect(await withdraw(s, tournamentId, memberId(3))).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId, status: 'draft' }),
    });
    const other = '01900000-0000-7000-8000-0000000000ff';
    expect(await withdraw(s, other, memberId(3))).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: other }),
    });
  });

  it('keeps a live match of the withdrawn player; its retirement decides the fixture, the later one is derived', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    // ko-r1-m1 is P1 (A) vs P4 (B).
    const matchId = await startOk(s, tournamentId, 'ko-r1-m1');
    expect((await withdraw(s, tournamentId, memberId(4))).ok).toBe(true);

    const during = fixtureOf(await viewOf(s, tournamentId), 'ko-r1-m1');
    expect(during).toMatchObject({ matchId, matchStatus: 'live', derived: false, outcome: null });
    // The scorer goes on: P1 retires injured, so the withdrawn P4 wins this match.
    const retired = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: batch(1, [
        ...points('B', 2),
        { type: 'match.abandoned', reason: 'retired', winner: 'B' },
      ]),
      confirmation: { confirmed: true },
    });
    expect(retired.ok).toBe(true);
    await recordOk(s, tournamentId, 'ko-r1-m2', won('A'));

    const v = await viewOf(s, tournamentId);
    expect(fixtureOf(v, 'ko-r1-m1')).toMatchObject({
      status: 'done',
      outcome: { kind: 'retired', winner: 'B' },
      matchStatus: 'abandoned',
      derived: false,
    });
    const final = fixtureOf(v, 'ko-r2-m1');
    expect(playerOf(final.a)).toBe(memberId(4));
    expect(final).toMatchObject({
      status: 'done',
      outcome: { kind: 'walkover', winner: 'B' },
      derived: true,
      matchId: null,
    });
    expect(v.complete).toBe(true);
    expect(await storedMatches(s, tournamentId)).toHaveLength(2);
  });

  it('voids the live match of a withdrawn player: the fixture becomes a derived walkover, unrated, and cannot start', async () => {
    const { s, tournamentId } = await drawnTournament(POOL_THEN_FINAL_PLAN, FOUR);
    // pool-g1-r1-m1 is P2 (A) v P4 (B): live when P4 withdraws, so it waits for its match.
    const matchId = await startOk(s, tournamentId, 'pool-g1-r1-m1');
    expect((await withdraw(s, tournamentId, memberId(4))).ok).toBe(true);
    expect(fixtureOf(await viewOf(s, tournamentId), 'pool-g1-r1-m1')).toMatchObject({
      status: 'ready',
      derived: false,
      matchStatus: 'live',
    });
    const leagueBefore = await leagueHistoryOf(s);

    const voided = await voidFixtureMatch(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'pool-g1-r1-m1',
    });
    expect(voided.ok).toBe(true);
    const v = await viewOf(s, tournamentId);
    expect(fixtureOf(v, 'pool-g1-r1-m1')).toMatchObject({
      status: 'done',
      outcome: { kind: 'walkover', winner: 'A' },
      derived: true,
    });
    expect(
      await startFixtureMatch(s.deps)(s.ctx, {
        tournamentId,
        fixtureId: 'pool-g1-r1-m1',
        firstServer: 'A',
        leftSide: 'A',
      }),
    ).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: 'pool-g1-r1-m1',
        reason: 'not-pending',
        status: 'done',
      }),
    });
    // Match points 2 / 0 (Reg 3.7.5.1); P4 lost all three by walkover.
    const rows = v.stages[0]?.standings ?? [];
    expect(rows.find((r) => r.playerId === OPPONENT_ID)).toMatchObject({ matchPoints: 2 });
    expect(rows.find((r) => r.playerId === memberId(4))).toMatchObject({
      played: 3,
      lost: 3,
      matchPoints: 0,
    });
    // The voided match had no result: nothing reaches the rating.
    expect(await leagueHistoryOf(s)).toBe(leagueBefore);
    expect(await storedMatches(s, tournamentId)).toEqual([
      expect.objectContaining({ id: matchId, status: 'voided', outcome: null }),
    ]);
  });

  it('loses to a match started after it read: CONCURRENT_MODIFICATION, nothing written', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FOUR);
    const held = holdNextCommit(s.deps.store);
    const withdrawing = withdrawEntry({ ...s.deps, store: held.store })(s.ctx, {
      tournamentId,
      playerId: memberId(4),
    });
    await held.committing;
    const started = await startFixtureMatch(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      firstServer: 'A',
      leftSide: 'A',
    });
    expect(started.ok).toBe(true);
    held.release();
    expect(await withdrawing).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
    const v = await viewOf(s, tournamentId);
    expect(v.entries.find((e) => e.playerId === memberId(4))).toMatchObject({ withdrawn: false });
  });
});
