import type { TournamentView } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { removeMember } from '../../leagues/index.js';
import { appendEvents } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import { seedLinkedMatch } from '../../testing/linked-matches.js';
import { batch, BO1, holdNextCommit, OPPONENT_ID, points } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  KNOCKOUT_PLAN,
  leagueWith,
  memberId,
  patchEntry,
  patchTournament,
  POOL_THEN_FINAL_PLAN,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { getTournament } from '../queries/get-tournament.query.js';
import { cancelTournament } from './cancel-tournament.command.js';
import { startFixtureMatch } from './start-fixture-match.command.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const FOUR = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];
const sides = { firstServer: 'A', leftSide: 'A' } as const;
const confirmed = { confirmation: { confirmed: true } } as const;

/** A drawn tournament of `players` (seeds in that order) on `plan`. */
async function drawn(plan: object, players: readonly string[] = FOUR) {
  const s = await leagueWith(players.length);
  const tournamentId = await draftWith(s, players, plan);
  await drawDirectly(s.deps, tournamentId, players);
  return { s, tournamentId };
}

async function view(s: Setup, tournamentId: string): Promise<TournamentView> {
  const r = await getTournament(s.deps)(s.ctx, { tournamentId });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const fixture = (v: TournamentView, id: string) =>
  v.stages.flatMap((st) => st.fixtures).find((f) => f.id === id);

const history = (s: Setup, tournamentId: string) =>
  s.deps.store.read(async (tx) => (await tx.get('tournamentHistory', tournamentId))?.version ?? 0);

const start = (s: Setup, tournamentId: string, fixtureId: string) =>
  startFixtureMatch(s.deps)(s.ctx, { tournamentId, fixtureId, ...sides });

const storedMatches = (s: Setup, tournamentId: string) =>
  s.deps.store.read((tx) => tx.byIndex('match', 'byTournament', tournamentId));

describe('startFixtureMatch (tournaments.startMatch, TR-8)', () => {
  it('starts a group fixture live with the stage rules and the tournament rated, scorable to the end', async () => {
    const { s, tournamentId } = await drawn(POOL_THEN_FINAL_PLAN);
    const before = await view(s, tournamentId);
    const fixtureId = before.stages[0]?.pending[0] ?? '';
    const f = fixture(before, fixtureId);
    if (f?.a.kind !== 'player' || f.b.kind !== 'player') throw new Error('not a player fixture');

    const r = await start(s, tournamentId, fixtureId);
    if (!r.ok) throw new Error(r.error.code);
    const match = r.value.value;
    expect(match).toMatchObject({
      leagueId: s.leagueId,
      a: f.a.playerId,
      b: f.b.playerId,
      rules: BO1,
      rated: true,
      mode: 'live',
      status: 'live',
      outcome: null,
      playedAt: s.clock.now(),
      tournament: { tournamentId, fixtureId },
      state: { status: 'in-progress' },
    });
    expect(r.value.events).toEqual([]);
    const live = await view(s, tournamentId);
    expect(fixture(live, fixtureId)).toMatchObject({
      status: 'ready',
      matchId: match.id,
      matchStatus: 'live',
    });
    // The start moves the tournament version: a command decided before it conflicts.
    expect(live.version).not.toBe(before.version);

    const ended = await appendEvents(s.deps)(s.ctx, {
      matchId: match.id,
      events: batch(1, points('A', 11)),
      ...confirmed,
    });
    expect(ended).toMatchObject({ ok: true, value: { value: { view: { status: 'finished' } } } });
    expect(fixture(await view(s, tournamentId), fixtureId)).toMatchObject({
      status: 'done',
      outcome: { kind: 'played', winner: 'A', games: [[11, 0]] },
      matchId: match.id,
      matchStatus: 'finished',
    });
  });

  it('takes rated from the tournament', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    await patchTournament(s.deps, tournamentId, { rated: false });
    const r = await start(s, tournamentId, 'ko-r1-m1');
    expect(r).toMatchObject({ ok: true, value: { value: { rated: false } } });
  });

  it('writes the match, its match.started and one tournamentHistory bump; logs match.started', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    const r = await start(s, tournamentId, 'ko-r1-m1');
    if (!r.ok) throw new Error(r.error.code);
    const matchId = r.value.value.id;
    const events = await s.deps.store.read((tx) => tx.byIndex('matchEvent', 'byMatch', matchId));
    expect(events.map((e) => e.event)).toEqual([
      { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ]);
    expect(await history(s, tournamentId)).toBe(1);
    expect(await s.deps.store.read((tx) => tx.get('leagueHistory', s.leagueId))).toBeUndefined();
    expect(s.logger.lines.filter((l) => l.event === 'match.started')).toEqual([
      {
        level: 'info',
        event: 'match.started',
        fields: { matchId, leagueId: s.leagueId, tournamentId, fixtureId: 'ko-r1-m1' },
      },
    ]);
  });

  it('refuses a second start while the first is live: FIXTURE_HAS_MATCH', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    const first = await start(s, tournamentId, 'ko-r1-m1');
    if (!first.ok) throw new Error(first.error.code);
    const h = await history(s, tournamentId);
    expect(await start(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('FIXTURE_HAS_MATCH', {
        fixtureId: 'ko-r1-m1',
        matchId: first.value.value.id,
      }),
    });
    expect(await storedMatches(s, tournamentId)).toHaveLength(1);
    expect(await history(s, tournamentId)).toBe(h);
  });

  it.each([
    ['an unknown fixture', { fixtureId: 'ko-r9-m9', reason: 'unknown-fixture', status: 'unknown' }],
    ['a waiting fixture', { fixtureId: 'ko-r2-m1', reason: 'not-pending', status: 'waiting' }],
  ] as const)('refuses %s: FIXTURE_NOT_READY', async (_name, details) => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    expect(await start(s, tournamentId, details.fixtureId)).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', details),
    });
    expect(await storedMatches(s, tournamentId)).toEqual([]);
  });

  it('refuses a bye: FIXTURE_NOT_READY', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN, FOUR.slice(0, 3));
    const bye = (await view(s, tournamentId)).stages[0]?.fixtures.find((f) => f.status === 'bye');
    if (bye === undefined) throw new Error('no bye');
    expect(await start(s, tournamentId, bye.id)).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: bye.id,
        reason: 'not-pending',
        status: 'bye',
      }),
    });
  });

  it('refuses a done fixture: FIXTURE_NOT_READY', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    await seedLinkedMatch(s.deps, {
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: memberId(4),
      rules: BO1,
      rated: true,
      link: { tournamentId, fixtureId: 'ko-r1-m1' },
      now: s.clock.now(),
      outcome: { kind: 'walkover', winner: 'A' },
    });
    expect(await start(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: 'ko-r1-m1',
        reason: 'not-pending',
        status: 'done',
      }),
    });
  });

  it('refuses a fixture of a withdrawn player: done by a derived walkover', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    await patchEntry(s.deps, tournamentId, memberId(4), { withdrawnAt: s.clock.now() });
    expect(await start(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: 'ko-r1-m1',
        reason: 'not-pending',
        status: 'done',
      }),
    });
  });

  it('refuses a fixture whose side withdrew during its live match: FIXTURE_NOT_READY', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    const live = await start(s, tournamentId, 'ko-r1-m1');
    if (!live.ok) throw new Error(live.error.code);
    await patchEntry(s.deps, tournamentId, memberId(4), { withdrawnAt: s.clock.now() });
    // The live match holds the fixture (no derived walkover over it): still ready, but a side is out.
    expect(await start(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: 'ko-r1-m1',
        status: 'ready',
        reason: 'side-out',
        playerId: memberId(4),
      }),
    });
  });

  it('refuses a fixture whose side was disqualified from the event during its live match, as a withdrawn side (TR-12)', async () => {
    const { s, tournamentId } = await drawn(POOL_THEN_FINAL_PLAN);
    const own = (await view(s, tournamentId)).stages[0]?.fixtures.filter((f) =>
      [f.a, f.b].some((x) => x.kind === 'player' && x.playerId === memberId(4)),
    );
    const [held, ...others] = own ?? [];
    if (held === undefined || others.length !== 2)
      throw new Error('memberId(4) has 3 pool fixtures');
    const live = await start(s, tournamentId, held.id);
    if (!live.ok) throw new Error(live.error.code);
    for (const f of others) {
      if (f.a.kind !== 'player' || f.b.kind !== 'player') throw new Error('not a player fixture');
      const winner = f.a.playerId === memberId(4) ? 'B' : 'A';
      await seedLinkedMatch(s.deps, {
        leagueId: s.leagueId,
        a: f.a.playerId,
        b: f.b.playerId,
        rules: BO1,
        rated: true,
        link: { tournamentId, fixtureId: f.id },
        now: s.clock.now(),
        outcome: { kind: 'disqualified', winner, games: [winner === 'A' ? [5, 3] : [3, 5]] },
      });
    }
    const out = (await view(s, tournamentId)).stages[0]?.standings.find(
      (r) => r.playerId === memberId(4),
    );
    expect(out?.disqualified).toBe(true);
    // Not FIXTURE_HAS_MATCH: the out side is checked first, exactly as for a withdrawn side.
    expect(await start(s, tournamentId, held.id)).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', {
        fixtureId: held.id,
        status: 'ready',
        reason: 'side-out',
        playerId: memberId(4),
      }),
    });
  });

  it('lets a player removed from the league after the draw play (spec 4b §5.2)', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    const removed = await removeMember(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      playerId: memberId(4),
    });
    expect(removed.ok).toBe(true);
    expect(await start(s, tournamentId, 'ko-r1-m1')).toMatchObject({
      ok: true,
      value: { value: { a: ACTOR_ID, b: memberId(4), status: 'live' } },
    });
  });

  it('refuses a draft and a cancelled tournament: TOURNAMENT_NOT_DRAWN', async () => {
    const s = await leagueWith(4);
    const draft = await draftWith(s, FOUR);
    expect(await start(s, draft, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId: draft, status: 'draft' }),
    });
    await drawDirectly(s.deps, draft, FOUR);
    await cancelTournament(s.deps)(s.ctx, { tournamentId: draft });
    expect(await start(s, draft, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId: draft, status: 'cancelled' }),
    });
    expect(await storedMatches(s, draft)).toEqual([]);
  });

  it('refuses an unknown tournament and invalid input', async () => {
    const s = await leagueWith(2);
    expect(await start(s, 'nope', 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: 'nope' }),
    });
    expect(
      await startFixtureMatch(s.deps)(s.ctx, { tournamentId: 'nope', fixtureId: 'ko-r1-m1' }),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
  });

  it('loses to a cancel committed after it read: CONCURRENT_MODIFICATION, nothing written', async () => {
    const { s, tournamentId } = await drawn(KNOCKOUT_PLAN);
    const held = holdNextCommit(s.deps.store);
    const starting = startFixtureMatch({ ...s.deps, store: held.store })(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      ...sides,
    });
    await held.committing;
    const cancelled = await cancelTournament(s.deps)(s.ctx, { tournamentId });
    expect(cancelled.ok).toBe(true);
    const h = await history(s, tournamentId);
    held.release();
    expect(await starting).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
    expect(await storedMatches(s, tournamentId)).toEqual([]);
    expect(await history(s, tournamentId)).toBe(h);
  });
});
