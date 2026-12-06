import type { EntryId, StageId } from '@edgepong/domain/tournament';
import { describe, expect, it } from 'vitest';
import { removeMember } from '../../leagues/index.js';
import { leaderboard } from '../../rating/index.js';
import { appError } from '../../shared/app-core-error.js';
import { commitsTogether, OPPONENT_ID, recordJ3 } from '../../testing/match-fixtures.js';
import {
  draftWith,
  KNOCKOUT_PLAN,
  leagueWith,
  memberId,
  POOL_THEN_FINAL_PLAN,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { drawTournament } from './draw-tournament.command.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const FIVE = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4), memberId(5)];

const stored = (s: Setup, id: string) => s.deps.store.read((tx) => tx.get('tournament', id));

/** Seed per player id, as stored. */
const seedsOf = async (s: Setup, tournamentId: string): Promise<Record<string, number | null>> => {
  const entries = await s.deps.store.read((tx) =>
    tx.byIndex('tournamentEntry', 'byTournament', tournamentId),
  );
  return Object.fromEntries(entries.map((e) => [e.playerId, e.seed]));
};

/**
 * Five members: the actor and player 3 each beat the opponent (rated), players 4 and 5 have no rated match —
 * they share the league's start rating, so their order is a lot.
 */
async function ratedLeague(): Promise<Setup> {
  const s = await leagueWith(5);
  await recordJ3(s);
  await recordJ3(s, { a: memberId(3) });
  return s;
}

async function drawByRating(entryOrder: readonly string[]) {
  const s = await ratedLeague();
  const tournamentId = await draftWith(s, entryOrder);
  const result = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'rating' });
  if (!result.ok) throw new Error(result.error.code);
  return { s, tournamentId, result: result.value.value, seeds: await seedsOf(s, tournamentId) };
}

describe('drawTournament by rating (TR-3)', () => {
  it('seeds by the current league rating: rated players follow the leaderboard', async () => {
    const { s, seeds } = await drawByRating(FIVE);
    const board = await leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId });
    if (!board.ok) throw new Error(board.error.code);
    expect(board.value.rows.map((r) => r.player.id)).toEqual([ACTOR_ID, memberId(3), OPPONENT_ID]);
    expect(seeds[ACTOR_ID]).toBe(1);
    expect(seeds[memberId(3)]).toBe(2);
    // Players 4 and 5 have the start rating, above the opponent who lost.
    expect([seeds[memberId(4)], seeds[memberId(5)]].sort()).toEqual([3, 4]);
    expect(seeds[OPPONENT_ID]).toBe(5);
  });

  it('breaks the tie the same way on every run and whatever order the entries were added in', async () => {
    const first = await drawByRating(FIVE);
    const again = await drawByRating(FIVE);
    const reversed = await drawByRating([...FIVE].reverse());
    expect(again.seeds).toEqual(first.seeds);
    expect(reversed.seeds).toEqual(first.seeds);
    expect(reversed.result.stages).toEqual(first.result.stages);
  });

  it('stores the draw: status drawn, method, a fresh seed and the time; the view is projected', async () => {
    const s = await ratedLeague();
    const tournamentId = await draftWith(s, FIVE);
    s.clock.advance(7);
    const before = await stored(s, tournamentId);
    const result = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'rating' });
    const after = await stored(s, tournamentId);
    expect(after).toMatchObject({
      status: 'drawn',
      draw: { method: 'rating', at: s.clock.now() },
      version: (before?.version ?? 0) + 1,
      updatedAt: s.clock.now(),
    });
    // The lot seed is a fresh id of the IdGenerator, used for nothing else.
    expect(after?.draw?.seed).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: {
          id: tournamentId,
          status: 'drawn',
          version: `${after?.version}.0`,
          stages: [{ stageId: 'ko' }],
        },
        events: [],
      },
    });
    if (!result.ok) throw new Error(result.error.code);
    expect(result.value.value.entries).toContainEqual({
      playerId: ACTOR_ID,
      seed: 1,
      withdrawn: false,
    });
  });

  it('logs tournament.drawn with the ids and the entry count', async () => {
    const s = await ratedLeague();
    const tournamentId = await draftWith(s, FIVE);
    await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'rating' });
    expect(s.logger.lines.filter((l) => l.event === 'tournament.drawn')).toEqual([
      {
        level: 'info',
        event: 'tournament.drawn',
        fields: { tournamentId, leagueId: s.leagueId, entries: 5 },
      },
    ]);
  });
});

describe('drawTournament manual and random (TR-3)', () => {
  it('seeds a manual draw in the given order', async () => {
    const s = await leagueWith(4);
    const order = [memberId(4), ACTOR_ID, memberId(3), OPPONENT_ID];
    const tournamentId = await draftWith(s, order.slice().reverse());
    const r = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'manual', order });
    expect(r.ok).toBe(true);
    expect(await seedsOf(s, tournamentId)).toEqual({
      [memberId(4)]: 1,
      [ACTOR_ID]: 2,
      [memberId(3)]: 3,
      [OPPONENT_ID]: 4,
    });
    expect(await stored(s, tournamentId)).toMatchObject({ draw: { method: 'manual' } });
  });

  it('seeds a random draw 1..n, the same for the same field in any entry order', async () => {
    const draw = async (players: readonly string[]) => {
      const s = await leagueWith(4);
      const tournamentId = await draftWith(s, players);
      const r = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' });
      expect(r.ok).toBe(true);
      return seedsOf(s, tournamentId);
    };
    const four = FIVE.slice(0, 4);
    const seeds = await draw(four);
    expect(Object.values(seeds).sort()).toEqual([1, 2, 3, 4]);
    expect(await draw([...four].reverse())).toEqual(seeds);
  });

  it.each([
    ['missing one entry', [ACTOR_ID, OPPONENT_ID, memberId(3)], 'order-missing', memberId(4)],
    [
      'naming a player not entered',
      [...FIVE.slice(0, 4), memberId(5)],
      'order-not-entered',
      memberId(5),
    ],
    [
      'listing an entry twice',
      [ACTOR_ID, OPPONENT_ID, memberId(3), ACTOR_ID],
      'order-repeats',
      ACTOR_ID,
    ],
  ] as const)(
    'rejects a manual order %s: ENTRIES_INVALID, nothing written',
    async (_, order, reason, entryId) => {
      const s = await leagueWith(5);
      const tournamentId = await draftWith(s, FIVE.slice(0, 4));
      const before = await stored(s, tournamentId);
      expect(
        await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'manual', order }),
      ).toEqual({
        ok: false,
        error: appError('ENTRIES_INVALID', { reason, entryId: entryId as string as EntryId }),
      });
      expect(await stored(s, tournamentId)).toEqual(before);
      expect(Object.values(await seedsOf(s, tournamentId))).toEqual([null, null, null, null]);
    },
  );
});

describe('drawTournament failures', () => {
  const GROUPS_OF_THREE = {
    stages: [
      {
        stageId: 'grp',
        formatId: 'round-robin-groups',
        config: {
          groupCount: 3,
          qualifiersPerGroup: 1,
          rules: POOL_THEN_FINAL_PLAN.stages[0].config.rules,
        },
      },
    ],
  };

  it('rejects 3 entries for a 3-group plan with the stage: nothing written', async () => {
    const s = await leagueWith(3);
    const tournamentId = await draftWith(s, FIVE.slice(0, 3), GROUPS_OF_THREE);
    const before = await stored(s, tournamentId);
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' })).toEqual({
      ok: false,
      error: appError('ENTRIES_INVALID', {
        reason: 'too-few',
        entries: 3,
        groupCount: 3,
        stageId: 'grp' as StageId,
      }),
    });
    expect(await stored(s, tournamentId)).toEqual(before);
    expect(s.logger.lines.some((l) => l.event === 'tournament.drawn')).toBe(false);
  });

  it('rejects a stage config its field does not fit as PLAN_INVALID with the stage', async () => {
    const s = await leagueWith(2);
    // Two entries in one group of two: two qualifiers per group would be the whole group.
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID], POOL_THEN_FINAL_PLAN);
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' })).toEqual({
      ok: false,
      error: appError('PLAN_INVALID', {
        stageId: 'pool' as StageId,
        reason: 'config',
        field: 'qualifiersPerGroup',
      }),
    });
  });

  it('rejects a single entry for a knockout', async () => {
    const s = await leagueWith(2);
    const tournamentId = await draftWith(s, [ACTOR_ID], KNOCKOUT_PLAN);
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' })).toEqual({
      ok: false,
      error: appError('ENTRIES_INVALID', {
        reason: 'too-few',
        entries: 1,
        stageId: 'ko' as StageId,
      }),
    });
  });

  it('rejects a second draw with TOURNAMENT_NOT_DRAFT', async () => {
    const s = await leagueWith(2);
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    expect((await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' })).ok).toBe(true);
    const drawn = await stored(s, tournamentId);
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status: 'drawn' }),
    });
    expect(await stored(s, tournamentId)).toEqual(drawn);
  });

  it('rejects an unknown tournament', async () => {
    const s = await leagueWith(2);
    const ghost = '00000000-0009-7000-8000-000000000009';
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId: ghost, method: 'random' })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: ghost }),
    });
  });

  it('rejects a manual draw without an order (contract)', async () => {
    const s = await leagueWith(2);
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'manual' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
  });

  it('rejects an entry removed from the league since it was entered: NOT_A_MEMBER', async () => {
    const s = await leagueWith(3);
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID, memberId(3)]);
    await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: memberId(3) });
    const before = await stored(s, tournamentId);
    expect(await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' })).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: memberId(3) }),
    });
    expect(await stored(s, tournamentId)).toEqual(before);
    expect(Object.values(await seedsOf(s, tournamentId))).toEqual([null, null, null]);
  });

  it('loses to a concurrent removal of an entry from the league', async () => {
    const s = await leagueWith(3);
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID, memberId(3)]);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [removed, drawn] = await Promise.all([
      removeMember(deps)(s.ctx, { leagueId: s.leagueId, playerId: memberId(3) }),
      drawTournament(deps)(s.ctx, { tournamentId, method: 'random' }),
    ]);
    expect(removed.ok).toBe(true);
    expect(drawn).toMatchObject({
      ok: false,
      error: { code: 'CONCURRENT_MODIFICATION', details: { conflicts: [{ kind: 'membership' }] } },
    });
    expect(await stored(s, tournamentId)).toMatchObject({ status: 'draft', draw: null });
  });
});
