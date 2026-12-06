import type { MatchOutcome, TournamentView } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { removeMember } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { BO1, commitsTogether, OPPONENT_ID } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  leagueWith,
  memberId,
  POOL_THEN_FINAL_PLAN,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { getTournament } from '../queries/get-tournament.query.js';
import { cancelTournament } from './cancel-tournament.command.js';
import { correctFixtureResult } from './correct-fixture-result.command.js';
import { recordFixtureResult } from './record-fixture-result.command.js';
import { startFixtureMatch } from './start-fixture-match.command.js';
import { withdrawEntry } from './withdraw-entry.command.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const FOUR = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];
const confirmed = { confirmation: { confirmed: true } } as const;
const played: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 6]] };
const walkover: MatchOutcome = { kind: 'walkover', winner: 'B' };

/** A drawn 4-player knockout (seeds in `FOUR` order): `ko-r1-m1` is 1 v 4, `ko-r1-m2` is 2 v 3. */
async function drawnFour() {
  const s = await leagueWith(4);
  const tournamentId = await draftWith(s, FOUR);
  await drawDirectly(s.deps, tournamentId, FOUR);
  return { s, tournamentId };
}

async function view(s: Setup, tournamentId: string): Promise<TournamentView> {
  const r = await getTournament(s.deps)(s.ctx, { tournamentId });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const fixture = (v: TournamentView, id: string) =>
  v.stages.flatMap((st) => st.fixtures).find((f) => f.id === id);

const versionOf = (s: Setup, kind: 'tournamentHistory' | 'leagueHistory', id: string) =>
  s.deps.store.read(async (tx) => (await tx.get(kind, id))?.version ?? 0);

const storedMatches = (s: Setup, tournamentId: string) =>
  s.deps.store.read((tx) => tx.byIndex('match', 'byTournament', tournamentId));

const record = (s: Setup, tournamentId: string, fixtureId: string, patch: object = {}) =>
  recordFixtureResult(s.deps)(s.ctx, {
    tournamentId,
    fixtureId,
    outcome: played,
    ...confirmed,
    ...patch,
  });

describe('recordFixtureResult (tournaments.recordResult, TR-8, TR-10, MT-7)', () => {
  it('records a result after the fact: a finished linked match, rated, the fixture done', async () => {
    const { s, tournamentId } = await drawnFour();
    s.clock.advance(5);
    const r = await record(s, tournamentId, 'ko-r1-m1', { playedAt: 1234 });
    if (!r.ok) throw new Error(r.error.code);
    const match = r.value.value;
    expect(match).toMatchObject({
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: memberId(4),
      rules: BO1,
      rated: true,
      mode: 'after-the-fact',
      status: 'finished',
      outcome: played,
      playedAt: 1234,
      endedAt: 1234,
      confirmation: { by: ACTOR_ID, at: s.clock.now() },
      tournament: { tournamentId, fixtureId: 'ko-r1-m1' },
    });
    expect(r.value.events).toEqual([
      { type: 'MatchFinished', leagueId: s.leagueId, matchId: match.id },
    ]);
    expect(fixture(await view(s, tournamentId), 'ko-r1-m1')).toMatchObject({
      status: 'done',
      outcome: played,
      matchId: match.id,
      matchStatus: 'finished',
      derived: false,
    });
    expect(await versionOf(s, 'tournamentHistory', tournamentId)).toBe(1);
    expect(await versionOf(s, 'leagueHistory', s.leagueId)).toBe(1);
    expect(s.logger.lines.filter((l) => l.event === 'match.finished')).toEqual([
      {
        level: 'info',
        event: 'match.finished',
        fields: {
          matchId: match.id,
          leagueId: s.leagueId,
          tournamentId,
          fixtureId: 'ko-r1-m1',
          status: 'finished',
          rated: true,
        },
      },
    ]);
  });

  it('plays it now when playedAt is not given', async () => {
    const { s, tournamentId } = await drawnFour();
    s.clock.advance(7);
    expect(await record(s, tournamentId, 'ko-r1-m1')).toMatchObject({
      ok: true,
      value: { value: { playedAt: s.clock.now(), endedAt: s.clock.now() } },
    });
  });

  it('records a walkover: the fixture done, nothing for the rating', async () => {
    const { s, tournamentId } = await drawnFour();
    const r = await record(s, tournamentId, 'ko-r1-m2', { outcome: walkover });
    expect(r).toMatchObject({ ok: true, value: { value: { outcome: walkover } } });
    expect(fixture(await view(s, tournamentId), 'ko-r1-m2')).toMatchObject({
      status: 'done',
      outcome: walkover,
      derived: false,
    });
    expect(await versionOf(s, 'tournamentHistory', tournamentId)).toBe(1);
    // A walkover is not ratable (TR-10): the league's rating watermark does not move.
    expect(await versionOf(s, 'leagueHistory', s.leagueId)).toBe(0);
  });

  // Reg 3.7.5.1: the loser of an unfinished match scores 0 match points, but the match counts as played.
  it.each(['retired', 'disqualified'] as const)(
    'records a %s outcome in a group: played, 0 match points for the loser, not rated',
    async (kind) => {
      const s = await leagueWith(4);
      const tournamentId = await draftWith(s, FOUR, POOL_THEN_FINAL_PLAN);
      await drawDirectly(s.deps, tournamentId, FOUR);
      // Bo1: A leaves (or is disqualified) at 3–5 in the only game.
      const outcome: MatchOutcome = { kind, winner: 'B', games: [[3, 5]] };
      const r = await record(s, tournamentId, 'pool-g1-r1-m1', { outcome });
      expect(r).toMatchObject({ ok: true, value: { value: { status: 'finished', outcome } } });
      if (!r.ok) throw new Error(r.error.code);
      const { a, b } = r.value.value;
      const v = await view(s, tournamentId);
      expect(fixture(v, 'pool-g1-r1-m1')).toMatchObject({
        status: 'done',
        outcome,
        derived: false,
      });
      const row = (playerId: string) => v.stages[0]?.standings.find((x) => x.playerId === playerId);
      expect(row(b)).toMatchObject({ played: 1, won: 1, lost: 0, matchPoints: 2 });
      expect(row(a)).toMatchObject({ played: 1, won: 0, lost: 1, matchPoints: 0 });
      // Only a match played to the end is rated (isRatable, ADR-0008).
      expect(await versionOf(s, 'leagueHistory', s.leagueId)).toBe(0);
    },
  );

  it('refuses a waiting knockout fixture: FIXTURE_NOT_READY', async () => {
    const { s, tournamentId } = await drawnFour();
    expect(await record(s, tournamentId, 'ko-r2-m1')).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: 'ko-r2-m1',
        reason: 'not-pending',
        status: 'waiting',
      }),
    });
    expect(await storedMatches(s, tournamentId)).toEqual([]);
  });

  it('refuses a fixture with a live match: FIXTURE_HAS_MATCH', async () => {
    const { s, tournamentId } = await drawnFour();
    const live = await startFixtureMatch(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      firstServer: 'A',
      leftSide: 'A',
    });
    if (!live.ok) throw new Error(live.error.code);
    expect(await record(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('FIXTURE_HAS_MATCH', { fixtureId: 'ko-r1-m1', matchId: live.value.value.id }),
    });
  });

  it('judges the outcome by the stage rules: RESULT_INVALID', async () => {
    const { s, tournamentId } = await drawnFour();
    const r = await record(s, tournamentId, 'ko-r1-m1', {
      outcome: { kind: 'played', winner: 'A', games: [[11, 10]] },
    });
    expect(r).toMatchObject({ ok: false, error: { code: 'RESULT_INVALID', details: { game: 0 } } });
    expect(await storedMatches(s, tournamentId)).toEqual([]);
  });

  it('requires the MT-7 confirmation: CONFIRMATION_REQUIRED', async () => {
    const { s, tournamentId } = await drawnFour();
    expect(
      await recordFixtureResult(s.deps)(s.ctx, {
        tournamentId,
        fixtureId: 'ko-r1-m1',
        outcome: played,
      }),
    ).toEqual({ ok: false, error: appError('CONFIRMATION_REQUIRED') });
    expect(await storedMatches(s, tournamentId)).toEqual([]);
  });

  it('lets a player removed from the league after the draw play', async () => {
    const { s, tournamentId } = await drawnFour();
    const removed = await removeMember(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      playerId: OPPONENT_ID,
    });
    expect(removed.ok).toBe(true);
    const r = await record(s, tournamentId, 'ko-r1-m2');
    expect(r).toMatchObject({ ok: true, value: { value: { status: 'finished' } } });
    if (!r.ok) throw new Error(r.error.code);
    expect([r.value.value.a, r.value.value.b]).toContain(OPPONENT_ID);
  });

  it('refuses a cancelled tournament: TOURNAMENT_NOT_DRAWN', async () => {
    const { s, tournamentId } = await drawnFour();
    await cancelTournament(s.deps)(s.ctx, { tournamentId });
    expect(await record(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId, status: 'cancelled' }),
    });
    expect(await storedMatches(s, tournamentId)).toEqual([]);
  });

  it('two results for different fixtures from one snapshot: the second conflicts on tournamentHistory', async () => {
    const { s, tournamentId } = await drawnFour();
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const input = (fixtureId: string) => ({
      tournamentId,
      fixtureId,
      outcome: walkover,
      ...confirmed,
    });
    const [first, second] = await Promise.all([
      recordFixtureResult(deps)(s.ctx, input('ko-r1-m1')),
      recordFixtureResult(deps)(s.ctx, input('ko-r1-m2')),
    ]);
    expect(first.ok).toBe(true);
    expect(second).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [
          { kind: 'tournament', id: tournamentId },
          { kind: 'tournamentHistory', id: tournamentId },
        ],
      }),
    });
    expect(await storedMatches(s, tournamentId)).toHaveLength(1);
    expect(await versionOf(s, 'tournamentHistory', tournamentId)).toBe(1);
  });
});

describe('recordFixtureResult: event disqualification (TR-12)', () => {
  /** A drawn group of `FOUR` (seeds in that order) into a final. */
  async function drawnPool() {
    const s = await leagueWith(4);
    const tournamentId = await draftWith(s, FOUR, POOL_THEN_FINAL_PLAN);
    await drawDirectly(s.deps, tournamentId, FOUR);
    return { s, tournamentId };
  }

  const fixtureOf = (v: TournamentView, x: string, y: string) => {
    const f = v.stages[0]?.fixtures.find((g) => {
      const ids = [g.a, g.b].map((side) => (side.kind === 'player' ? side.playerId : null));
      return ids.includes(x) && ids.includes(y);
    });
    if (f === undefined) throw new Error(`no fixture ${x}-${y}`);
    return f;
  };

  /** A disqualification won by `winnerSide` (an open Bo1 game, `won`–3). */
  const dq = (winnerSide: 'A' | 'B', won = 5) => ({
    kind: 'disqualified' as const,
    winner: winnerSide,
    games: [winnerSide === 'A' ? [won, 3] : [3, won]] as [number, number][],
  });

  /** `winner` beats `loser` by disqualification (an open Bo1 game, 5–3), played at `playedAt` if given. */
  async function disqualify(
    s: Setup,
    tournamentId: string,
    winner: string,
    loser: string,
    playedAt?: number,
  ) {
    const f = fixtureOf(await view(s, tournamentId), winner, loser);
    const side: 'A' | 'B' = f.a.kind === 'player' && f.a.playerId === winner ? 'A' : 'B';
    const r = await record(s, tournamentId, f.id, {
      outcome: dq(side),
      ...(playedAt === undefined ? {} : { playedAt }),
    });
    if (!r.ok) throw new Error(r.error.code);
    return { fixtureId: f.id, side };
  }

  /** The derived walkover of `x` v `y`: the player it went to. */
  async function walkoverWinner(s: Setup, tournamentId: string, x: string, y: string) {
    const f = fixtureOf(await view(s, tournamentId), x, y);
    expect(f).toMatchObject({ status: 'done', derived: true, outcome: { kind: 'walkover' } });
    const side = f.outcome?.winner === 'A' ? f.a : f.b;
    return side.kind === 'player' ? side.playerId : null;
  }

  it('orders out times by the end of play, not by when a result was entered (CR-1)', async () => {
    const { s, tournamentId } = await drawnPool();
    const [p1, p2, p3, p4] = FOUR.map(String) as [string, string, string, string];
    const t = s.clock.now();
    s.clock.advance(10);
    await disqualify(s, tournamentId, p1, p4);
    s.clock.advance(40);
    expect((await withdrawEntry(s.deps)(s.ctx, { tournamentId, playerId: p3 })).ok).toBe(true);
    s.clock.advance(50);
    // Played at t + 20, entered at t + 100: P4 is out at t + 20, before P3's withdrawal at t + 50.
    await disqualify(s, tournamentId, p2, p4, t + 20);
    // Both out: the later one, P3, gets the walkover.
    expect(await walkoverWinner(s, tournamentId, p3, p4)).toBe(p3);
  });

  it('keeps the out time when the first disqualification is corrected to another disqualification (TR-11)', async () => {
    const { s, tournamentId } = await drawnPool();
    const [p1, p2, p3, p4] = FOUR.map(String) as [string, string, string, string];
    s.clock.advance(10);
    const first = await disqualify(s, tournamentId, p1, p4);
    s.clock.advance(10);
    await disqualify(s, tournamentId, p2, p4);
    s.clock.advance(30);
    expect((await withdrawEntry(s.deps)(s.ctx, { tournamentId, playerId: p3 })).ok).toBe(true);
    expect(await walkoverWinner(s, tournamentId, p3, p4)).toBe(p3);

    s.clock.advance(150);
    const corrected = await correctFixtureResult(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: first.fixtureId,
      outcome: dq(first.side, 7),
      reason: 'score typo',
      ...confirmed,
    });
    expect(corrected.ok).toBe(true);
    // Still out at its second disqualification's end (t + 20), before P3 (t + 50): nothing moves.
    expect(await walkoverWinner(s, tournamentId, p3, p4)).toBe(p3);
    const flags = (await view(s, tournamentId)).stages[0]?.standings.map((r) => [
      r.playerId,
      r.disqualified,
    ]);
    expect(Object.fromEntries(flags ?? [])).toEqual({
      [p1]: false,
      [p2]: false,
      [p3]: false,
      [p4]: true,
    });
  });

  it('puts two entries out at the same clock tick: their mutual fixture goes to the better seed, both flagged', async () => {
    const { s, tournamentId } = await drawnPool();
    const [p1, p2, p3, p4] = FOUR.map(String) as [string, string, string, string];
    // No clock advance: all four results, and so both out times, share one instant.
    await disqualify(s, tournamentId, p1, p3);
    await disqualify(s, tournamentId, p2, p3);
    await disqualify(s, tournamentId, p1, p4);
    await disqualify(s, tournamentId, p2, p4);

    const v = await view(s, tournamentId);
    const mutual = fixtureOf(v, p3, p4);
    const p3Side = mutual.a.kind === 'player' && mutual.a.playerId === p3 ? 'A' : 'B';
    expect(mutual).toMatchObject({
      status: 'done',
      derived: true,
      outcome: { kind: 'walkover', winner: p3Side },
      matchId: null,
    });
    const flags = (v.stages[0]?.standings ?? []).map((r) => [r.playerId, r.disqualified]);
    expect(Object.fromEntries(flags)).toEqual({ [p1]: false, [p2]: false, [p3]: true, [p4]: true });
    // The same reads give the same projection.
    expect(await view(s, tournamentId)).toEqual(v);
  });
});
