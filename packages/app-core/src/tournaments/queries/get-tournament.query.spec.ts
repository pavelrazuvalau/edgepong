import type { FixtureView, SideView, TournamentView } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { StorageError } from '../../shared/storage-error.js';
import { commitVoid, seedLinkedMatch } from '../../testing/linked-matches.js';
import { BO1, OPPONENT_ID } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  KNOCKOUT_PLAN,
  KNOCKOUT_THIRD_PLACE_PLAN,
  leagueWith,
  memberId,
  patchEntry,
  patchTournament,
  POOL_THEN_FINAL_PLAN,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { getTournament } from './get-tournament.query.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const FOUR = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];

const view = async (s: Setup, tournamentId: string): Promise<TournamentView> => {
  const r = await getTournament(s.deps)(s.ctx, { tournamentId });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

const fixture = (v: TournamentView, id: string): FixtureView => {
  const f = v.stages.flatMap((st) => st.fixtures).find((x) => x.id === id);
  if (f === undefined) throw new Error(`no fixture ${id}`);
  return f;
};

const player = (side: SideView): string => {
  if (side.kind !== 'player') throw new Error(`side is ${side.kind}`);
  return side.playerId;
};

/** Seeds a linked match for `fixtureId` between its current sides; a finished walkover for A by default. */
const play = async (
  s: Setup,
  tournamentId: string,
  fixtureId: string,
  outcome: { kind: 'walkover'; winner: 'A' | 'B' } | null = { kind: 'walkover', winner: 'A' },
) => {
  const f = fixture(await view(s, tournamentId), fixtureId);
  return seedLinkedMatch(s.deps, {
    leagueId: s.leagueId,
    a: player(f.a),
    b: player(f.b),
    rules: BO1,
    rated: true,
    link: { tournamentId, fixtureId },
    now: s.clock.now(),
    ...(outcome === null ? {} : { outcome }),
  });
};

const drawn = async (plan: object, players: readonly string[]) => {
  const s = await leagueWith(players.length);
  const tournamentId = await draftWith(s, players, plan);
  await drawDirectly(s.deps, tournamentId, players);
  return { s, tournamentId };
};

describe('getTournament', () => {
  it('shows a draft: its entries in entry order, no stages, not complete', async () => {
    const s = await leagueWith(2);
    const tournamentId = await draftWith(s, [OPPONENT_ID, ACTOR_ID]);
    expect(await view(s, tournamentId)).toMatchObject({
      status: 'draft',
      complete: false,
      version: '3.0',
      entries: [
        { playerId: OPPONENT_ID, seed: null, withdrawn: false },
        { playerId: ACTOR_ID, seed: null, withdrawn: false },
      ],
      stages: [],
      finalStandings: [],
    });
  });

  it('rejects an unknown tournament', async () => {
    const s = await leagueWith(2);
    const tournamentId = '00000000-0009-7000-8000-000000000009';
    expect(await getTournament(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId }),
    });
  });

  it('projects a drawn knockout: entries by seed, players, empty sides and the next matches', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const v = await view(s, tournamentId);
    expect(v).toMatchObject({ status: 'drawn', complete: false, version: '6.0' });
    expect(v.entries.map((e) => [e.playerId, e.seed])).toEqual(FOUR.map((p, i) => [p, i + 1]));
    const [stage] = v.stages;
    expect(stage).toMatchObject({ stageId: 'ko', formatId: 'single-elimination' });
    expect(stage?.pending).toEqual(['ko-r1-m1', 'ko-r1-m2']);
    expect(stage?.drawNotes).toEqual({ relaxed: [] });
    const first = fixture(v, 'ko-r1-m1');
    expect(first).toMatchObject({
      round: 1,
      status: 'ready',
      outcome: null,
      matchId: null,
      matchStatus: null,
      derived: false,
    });
    expect([player(first.a), player(first.b)].sort()).toEqual([ACTOR_ID, memberId(4)].sort());
    expect(fixture(v, 'ko-r2-m1')).toMatchObject({
      status: 'waiting',
      a: { kind: 'empty' },
      b: { kind: 'empty' },
    });
  });

  it('shows a result with its match, and the history in the version', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const match = await play(s, tournamentId, 'ko-r1-m1');
    const v = await view(s, tournamentId);
    expect(v.version).toBe('6.1');
    const done = fixture(v, 'ko-r1-m1');
    expect(done).toMatchObject({
      status: 'done',
      outcome: { kind: 'walkover', winner: 'A' },
      matchId: match.id,
      matchStatus: 'finished',
      derived: false,
    });
    expect(fixture(v, 'ko-r2-m1').a).toEqual({ kind: 'player', playerId: player(done.a) });
    expect(v.stages[0]?.pending).toEqual(['ko-r1-m2']);
  });

  it.each([
    ['a knockout', KNOCKOUT_PLAN, FOUR, 'ko-r1-m1'],
    ['a pool before its final', POOL_THEN_FINAL_PLAN, FOUR.slice(0, 3), null],
  ] as const)(
    'shows no final standings while %s is incomplete, one result played',
    async (_name, plan, players, fixtureId) => {
      const { s, tournamentId } = await drawn(plan, players);
      const first = fixtureId ?? (await view(s, tournamentId)).stages[0]?.pending[0] ?? '';
      await play(s, tournamentId, first);
      const v = await view(s, tournamentId);
      expect(v.complete).toBe(false);
      expect(v.finalStandings).toEqual([]);
    },
  );

  it('shows a live match on its fixture, still pending, without an outcome', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const match = await play(s, tournamentId, 'ko-r1-m2', null);
    const v = await view(s, tournamentId);
    expect(fixture(v, 'ko-r1-m2')).toMatchObject({
      status: 'ready',
      outcome: null,
      matchId: match.id,
      matchStatus: 'live',
    });
  });

  it('shows a voided match on its fixture, pending again; a new match there replaces it', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const voided = await play(s, tournamentId, 'ko-r1-m1', null);
    await commitVoid(s.deps, voided.id, s.clock.now());
    expect(fixture(await view(s, tournamentId), 'ko-r1-m1')).toMatchObject({
      status: 'ready',
      matchId: voided.id,
      matchStatus: 'voided',
    });
    const replay = await play(s, tournamentId, 'ko-r1-m1');
    expect(fixture(await view(s, tournamentId), 'ko-r1-m1')).toMatchObject({
      status: 'done',
      matchId: replay.id,
      matchStatus: 'finished',
    });
  });

  it('applies results round by round although the third-place id sorts first', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_THIRD_PLACE_PLAN, FOUR);
    await play(s, tournamentId, 'ko-r1-m1');
    await play(s, tournamentId, 'ko-r1-m2');
    await play(s, tournamentId, 'ko-3rd');
    await play(s, tournamentId, 'ko-r2-m1');
    const v = await view(s, tournamentId);
    expect(v.complete).toBe(true);
    expect(v.stages[0]?.pending).toEqual([]);
    expect(v.finalStandings.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(v.finalStandings[0]).toMatchObject({ provisional: false });
  });

  it('applies results stage by stage although the later stage id sorts first', async () => {
    const three = [ACTOR_ID, OPPONENT_ID, memberId(3)];
    const { s, tournamentId } = await drawn(POOL_THEN_FINAL_PLAN, three);
    const before = await view(s, tournamentId);
    expect(fixture(before, 'final-r1-m1')).toMatchObject({
      status: 'waiting',
      a: { kind: 'slot', stageId: 'pool', groupId: 'g1', position: 1 },
      b: { kind: 'slot', stageId: 'pool', groupId: 'g1', position: 2 },
    });
    for (let v = before; (v.stages[0]?.pending.length ?? 0) > 0; v = await view(s, tournamentId)) {
      for (const id of v.stages[0]?.pending ?? []) await play(s, tournamentId, id);
    }
    const pooled = await view(s, tournamentId);
    expect(pooled.stages[0]?.standings.map((r) => r.groupId)).toEqual(['g1', 'g1', 'g1']);
    expect(pooled.stages[1]?.pending).toEqual(['final-r1-m1']);
    expect(fixture(pooled, 'final-r1-m1').a.kind).toBe('player');
    await play(s, tournamentId, 'final-r1-m1');
    const v = await view(s, tournamentId);
    expect(v.complete).toBe(true);
    expect(fixture(v, 'final-r1-m1').status).toBe('done');
  });

  it('derives walkovers for a withdrawn entry and marks the entry withdrawn', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    await patchEntry(s.deps, tournamentId, memberId(4), { withdrawnAt: s.clock.now() });
    const v = await view(s, tournamentId);
    expect(v.entries.find((e) => e.playerId === memberId(4))?.withdrawn).toBe(true);
    expect(fixture(v, 'ko-r1-m1')).toMatchObject({
      status: 'done',
      derived: true,
      matchId: null,
      matchStatus: null,
    });
  });

  it('never derives a fixture that has a live match: it stays occupied', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const live = await play(s, tournamentId, 'ko-r1-m1', null);
    await patchEntry(s.deps, tournamentId, memberId(4), { withdrawnAt: s.clock.now() });
    expect(fixture(await view(s, tournamentId), 'ko-r1-m1')).toMatchObject({
      status: 'ready',
      derived: false,
      matchId: live.id,
      matchStatus: 'live',
    });
  });

  it('still projects a cancelled tournament', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    await patchTournament(s.deps, tournamentId, { status: 'cancelled' });
    expect(await view(s, tournamentId)).toMatchObject({
      status: 'cancelled',
      stages: [{ stageId: 'ko' }],
    });
  });

  it('throws STORAGE_CORRUPTED with the tournament id and the domain code for a result on no fixture', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    await seedLinkedMatch(s.deps, {
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      rules: BO1,
      rated: true,
      link: { tournamentId, fixtureId: 'ko-r9-m9' },
      now: s.clock.now(),
      outcome: { kind: 'walkover', winner: 'A' },
    });
    const thrown = await getTournament(s.deps)(s.ctx, { tournamentId }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(StorageError);
    expect(thrown).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: {
        kind: 'tournament',
        id: tournamentId,
        reason: 'UNKNOWN_FIXTURE',
        fixtureId: 'ko-r9-m9',
      },
    });
    // The domain refusal as the cause, named after its code, with its details.
    const cause = (thrown as StorageError).cause;
    expect(cause).toBeInstanceOf(Error);
    expect(cause).toMatchObject({ name: 'UNKNOWN_FIXTURE', details: { fixtureId: 'ko-r9-m9' } });
  });

  it('throws STORAGE_CORRUPTED for a drawn tournament with an unseeded entry', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const entry = await patchEntry(s.deps, tournamentId, OPPONENT_ID, { seed: null });
    await expect(getTournament(s.deps)(s.ctx, { tournamentId })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'tournamentEntry', id: entry, reason: 'invalid-record' },
    });
  });

  it('throws STORAGE_CORRUPTED when the stored plan no longer validates', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR);
    const plan = { stages: [{ stageId: 'ko', formatId: 'gone', config: {} }] };
    await patchTournament(s.deps, tournamentId, { plan });
    await expect(getTournament(s.deps)(s.ctx, { tournamentId })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'tournament', id: tournamentId, reason: 'PLAN_INVALID', stageId: 'ko' },
      cause: { name: 'PLAN_INVALID' },
    });
  });
});
