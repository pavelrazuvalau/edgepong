import type { TournamentView } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { appendEvents } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import { batch, OPPONENT_ID, points } from '../../testing/match-fixtures.js';
import {
  KNOCKOUT_THIRD_PLACE_PLAN,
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
  tournamentHistoryOf,
  viewOf,
  won,
  type PlaySetup,
} from '../../testing/tournament-play.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { correctFixtureResult } from './correct-fixture-result.command.js';
import { withdrawEntry } from './withdraw-entry.command.js';

const THREE = [ACTOR_ID, OPPONENT_ID, memberId(3)];
const FOUR = [...THREE, memberId(4)];

const correct = (s: PlaySetup, input: Record<string, unknown>) =>
  correctFixtureResult(s.deps)(s.ctx, {
    reason: 'wrong winner',
    confirmation: { confirmed: true },
    ...input,
  });

const storedMatch = (s: PlaySetup, id: string) => s.deps.store.read((tx) => tx.get('match', id));

const logged = (s: PlaySetup, event: string) =>
  s.logger.lines.filter((l) => l.event === event).map((l) => l.fields);

/** Every stored match of the tournament with its version: "nothing written" compares these. */
const snapshot = (s: PlaySetup, tournamentId: string) =>
  s.deps.store.read(async (tx) => ({
    matches: await tx.byIndex('match', 'byTournament', tournamentId),
    tournament: await tx.get('tournament', tournamentId),
    history: await tx.get('tournamentHistory', tournamentId),
  }));

/** The fixture of `x` and `y` in `v` (either side), with the side `winner` plays. */
function between(v: TournamentView, winner: string, loser: string) {
  const f = v.stages
    .flatMap((st) => st.fixtures)
    .find((x) => {
      const ids = [x.a, x.b].map((side) => (side.kind === 'player' ? side.playerId : null));
      return ids.includes(winner) && ids.includes(loser);
    });
  if (f === undefined) throw new Error(`no fixture ${winner}-${loser}`);
  const side: 'A' | 'B' = f.a.kind === 'player' && f.a.playerId === winner ? 'A' : 'B';
  return { id: f.id, side };
}

describe('correctFixtureResult: corrections that void the bracket (TR-11, spec 4b §5.3)', () => {
  it('swaps a qualifier: lists the started final, writes nothing; confirmed → the final is voided and pending with the new player', async () => {
    const { s, tournamentId } = await drawnTournament(POOL_THEN_FINAL_PLAN, THREE);
    // pool-g1-r1-m1 P1–P3, r2 P1–P2, r3 P2–P3: all won by A → the final is P1 vs P2.
    for (const id of ['pool-g1-r1-m1', 'pool-g1-r2-m1', 'pool-g1-r3-m1']) {
      await recordOk(s, tournamentId, id, won('A'));
    }
    const finalId = await startOk(s, tournamentId, 'final-r1-m1');
    expect(playerOf(fixtureOf(await viewOf(s, tournamentId), 'final-r1-m1').b)).toBe(OPPONENT_ID);
    const before = await snapshot(s, tournamentId);
    // P3 beat P2 after all: P2 and P3 tie on match points, P3 wins the head-to-head and qualifies.
    const input = { tournamentId, fixtureId: 'pool-g1-r3-m1', outcome: won('B') };

    expect(await correct(s, input)).toEqual({
      ok: false,
      error: appError('CORRECTION_AFFECTS_BRACKET', {
        voided: [{ fixtureId: 'final-r1-m1', matchId: finalId }],
      }),
    });
    expect(await snapshot(s, tournamentId)).toEqual(before);

    s.clock.advance(3);
    const r = await correct(s, { ...input, confirmVoided: ['final-r1-m1'] });
    expect(r.ok).toBe(true);
    expect(await storedMatch(s, finalId)).toMatchObject({
      status: 'voided',
      updatedAt: s.clock.now(),
    });
    const v = await viewOf(s, tournamentId);
    const final = fixtureOf(v, 'final-r1-m1');
    expect(final).toMatchObject({
      status: 'ready',
      matchId: finalId,
      matchStatus: 'voided',
      outcome: null,
    });
    expect([playerOf(final.a), playerOf(final.b)]).toEqual([ACTOR_ID, memberId(3)]);
    expect(v.stages[1]?.pending).toEqual(['final-r1-m1']);
    expect(logged(s, 'match.voided')).toEqual([{ matchId: finalId, tournamentId }]);
    expect(logged(s, 'tournament.corrected')).toMatchObject([{ voidedCount: 1 }]);
    // Its scorer is told the match left play; the fixture can be started again.
    expect(
      await appendEvents(s.deps)(s.ctx, { matchId: finalId, events: batch(1, points('A', 1)) }),
    ).toEqual({
      ok: false,
      error: appError('MATCH_NOT_LIVE', { matchId: finalId, status: 'voided' }),
    });
    expect(await startOk(s, tournamentId, 'final-r1-m1')).not.toBe(finalId);
  });

  it('with a withdrawn entry: lists only matches, never derived walkovers; they survive the confirmed correction (TR-10)', async () => {
    const { s, tournamentId } = await drawnTournament(POOL_THEN_FINAL_PLAN, FOUR);
    const [p1, p2, p3, p4] = FOUR.map(String) as [string, string, string, string];
    const at = async (winner: string, loser: string) =>
      between(await viewOf(s, tournamentId), winner, loser);
    const p2p4 = await at(p2, p4);
    await recordOk(s, tournamentId, p2p4.id, won(p2p4.side));
    const withdrawn = await withdrawEntry(s.deps)(s.ctx, { tournamentId, playerId: p4 });
    expect(withdrawn.ok).toBe(true);
    const derived = [(await at(p3, p4)).id, (await at(p1, p4)).id];
    const p1p3 = await at(p1, p3);
    await recordOk(s, tournamentId, p1p3.id, won(p1p3.side));
    const p1p2 = await at(p1, p2);
    await recordOk(s, tournamentId, p1p2.id, won(p1p2.side));
    const p2p3 = await at(p2, p3);
    await recordOk(s, tournamentId, p2p3.id, won(p2p3.side));
    // P1 6, P2 5, P3 4 (a walkover over P4), P4 1: the final is P1 v P2, started.
    const finalId = await startOk(s, tournamentId, 'final-r1-m1');

    // A score-only correction changes nobody's place: nothing to void, though the group is complete only
    // through P4's derived walkovers (without the withdrawal the final would have no sides and be voided).
    const score = { tournamentId, fixtureId: p1p3.id, outcome: won(p1p3.side, 9) };
    expect((await correct(s, score)).ok).toBe(true);
    expect(await storedMatch(s, finalId)).toMatchObject({ status: 'live' });

    // P3 beat P2 after all: P3 (5) passes P2 (4) and the started final is voided — the only listed fixture.
    const swap = { tournamentId, fixtureId: p2p3.id, outcome: won(p2p3.side === 'A' ? 'B' : 'A') };
    expect(await correct(s, swap)).toEqual({
      ok: false,
      error: appError('CORRECTION_AFFECTS_BRACKET', {
        voided: [{ fixtureId: 'final-r1-m1', matchId: finalId }],
      }),
    });
    const leagueBefore = await leagueHistoryOf(s);
    expect((await correct(s, { ...swap, confirmVoided: ['final-r1-m1'] })).ok).toBe(true);

    const v = await viewOf(s, tournamentId);
    for (const id of derived) {
      expect(fixtureOf(v, id)).toMatchObject({
        status: 'done',
        derived: true,
        outcome: { kind: 'walkover' },
        matchId: null,
      });
    }
    const final = fixtureOf(v, 'final-r1-m1');
    expect([playerOf(final.a), playerOf(final.b)]).toEqual([p1, p3]);
    // A derived walkover is no match: only the five played matches are stored, and the one rating bump
    // is the corrected result's (the voided final was live, so it never counted).
    const stored = await s.deps.store.read((tx) =>
      tx.byIndex('match', 'byTournament', tournamentId),
    );
    expect(stored).toHaveLength(5);
    expect(stored.map((m) => m.tournament?.fixtureId)).not.toContain(derived[0]);
    expect(stored.map((m) => m.tournament?.fixtureId)).not.toContain(derived[1]);
    expect(await leagueHistoryOf(s)).toBe(leagueBefore + 1);
  });

  it('rejects a confirmation given against a stale list with the new list, writing nothing', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_THIRD_PLACE_PLAN, FOUR);
    await recordOk(s, tournamentId, 'ko-r1-m1', won('A'));
    await recordOk(s, tournamentId, 'ko-r1-m2', won('A'));
    const finalId = await startOk(s, tournamentId, 'ko-r2-m1');
    const input = { tournamentId, fixtureId: 'ko-r1-m1', outcome: won('B') };

    const seen = await correct(s, input);
    expect(seen).toEqual({
      ok: false,
      error: appError('CORRECTION_AFFECTS_BRACKET', {
        voided: [{ fixtureId: 'ko-r2-m1', matchId: finalId }],
      }),
    });
    // Meanwhile the third-place match is played: the same correction now voids it too.
    const thirdId = await recordOk(s, tournamentId, 'ko-3rd', won('A'));
    const before = await snapshot(s, tournamentId);
    const leagueBefore = await leagueHistoryOf(s);

    expect(await correct(s, { ...input, confirmVoided: ['ko-r2-m1'] })).toEqual({
      ok: false,
      error: appError('CORRECTION_AFFECTS_BRACKET', {
        voided: [
          { fixtureId: 'ko-3rd', matchId: thirdId },
          { fixtureId: 'ko-r2-m1', matchId: finalId },
        ],
      }),
    });
    expect(await snapshot(s, tournamentId)).toEqual(before);

    // The new list, in any order and with a repeat, is the same set.
    const r = await correct(s, { ...input, confirmVoided: ['ko-r2-m1', 'ko-3rd', 'ko-r2-m1'] });
    expect(r.ok).toBe(true);
    expect(await storedMatch(s, finalId)).toMatchObject({ status: 'voided' });
    expect(await storedMatch(s, thirdId)).toMatchObject({ status: 'voided', outcome: won('A') });
    // The voided third-place match counted for the rating: it leaves it in the same commit.
    expect(await leagueHistoryOf(s)).toBe(leagueBefore + 1);
    expect(await tournamentHistoryOf(s, tournamentId)).toBe((before.history?.version ?? 0) + 1);
    expect(logged(s, 'match.voided')).toEqual([
      { matchId: thirdId, tournamentId },
      { matchId: finalId, tournamentId },
    ]);
    expect(logged(s, 'tournament.corrected')).toMatchObject([{ voidedCount: 2 }]);
    const v = await viewOf(s, tournamentId);
    expect(v.stages[0]?.pending).toEqual(['ko-r2-m1', 'ko-3rd']);
    expect(playerOf(fixtureOf(v, 'ko-r2-m1').a)).toBe(memberId(4));
  });
});
