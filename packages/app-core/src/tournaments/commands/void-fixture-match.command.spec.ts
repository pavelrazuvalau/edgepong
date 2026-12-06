import type { TournamentView } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { appendEvents, listMatches } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import { batch, holdNextCommit, OPPONENT_ID, points } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  KNOCKOUT_PLAN,
  leagueWith,
  memberId,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { getTournament } from '../queries/get-tournament.query.js';
import { cancelTournament } from './cancel-tournament.command.js';
import { recordFixtureResult } from './record-fixture-result.command.js';
import { startFixtureMatch } from './start-fixture-match.command.js';
import { voidFixtureMatch } from './void-fixture-match.command.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const FOUR = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];

async function drawnFour() {
  const s = await leagueWith(4);
  const tournamentId = await draftWith(s, FOUR, KNOCKOUT_PLAN);
  await drawDirectly(s.deps, tournamentId, FOUR);
  return { s, tournamentId };
}

async function view(s: Setup, tournamentId: string): Promise<TournamentView> {
  const r = await getTournament(s.deps)(s.ctx, { tournamentId });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

async function start(s: Setup, tournamentId: string, fixtureId: string): Promise<string> {
  const r = await startFixtureMatch(s.deps)(s.ctx, {
    tournamentId,
    fixtureId,
    firstServer: 'A',
    leftSide: 'A',
  });
  if (!r.ok) throw new Error(r.error.code);
  return r.value.value.id;
}

const voidIt = (s: Setup, tournamentId: string, fixtureId: string) =>
  voidFixtureMatch(s.deps)(s.ctx, { tournamentId, fixtureId });

const history = (s: Setup, tournamentId: string) =>
  s.deps.store.read(async (tx) => (await tx.get('tournamentHistory', tournamentId))?.version ?? 0);

const storedMatch = (s: Setup, id: string) => s.deps.store.read((tx) => tx.get('match', id));

describe('voidFixtureMatch (tournaments.voidMatch)', () => {
  it('voids a live match: the fixture is pending again and a new match can start', async () => {
    const { s, tournamentId } = await drawnFour();
    const matchId = await start(s, tournamentId, 'ko-r1-m1');
    const h = await history(s, tournamentId);
    s.clock.advance(4);

    const r = await voidIt(s, tournamentId, 'ko-r1-m1');
    expect(r).toMatchObject({
      ok: true,
      value: { value: { id: matchId, status: 'voided', outcome: null }, events: [] },
    });
    expect(await storedMatch(s, matchId)).toMatchObject({
      status: 'voided',
      updatedAt: s.clock.now(),
    });
    expect(await history(s, tournamentId)).toBe(h + 1);
    const v = await view(s, tournamentId);
    expect(v.stages[0]?.pending).toEqual(['ko-r1-m1', 'ko-r1-m2']);
    expect(s.logger.lines.filter((l) => l.event === 'match.voided')).toEqual([
      { level: 'info', event: 'match.voided', fields: { matchId, tournamentId } },
    ]);

    const again = await start(s, tournamentId, 'ko-r1-m1');
    expect(again).not.toBe(matchId);
    // Its scorer is told the match is gone from play.
    expect(
      await appendEvents(s.deps)(s.ctx, { matchId, events: batch(1, points('A', 1)) }),
    ).toEqual({
      ok: false,
      error: appError('MATCH_NOT_LIVE', { matchId, status: 'voided' }),
    });
  });

  it('shows and lists a voided match as not rated (CR-7)', async () => {
    const { s, tournamentId } = await drawnFour();
    const matchId = await start(s, tournamentId, 'ko-r1-m1');
    const r = await voidIt(s, tournamentId, 'ko-r1-m1');
    expect(r.ok && r.value.value.rated).toBe(false);
    const again = await start(s, tournamentId, 'ko-r1-m1');
    const listed = async (rated: boolean) => {
      const page = await listMatches(s.deps)(s.ctx, { leagueId: s.leagueId, rated });
      if (!page.ok) throw new Error(page.error.code);
      return page.value.matches.map((m) => [m.id, m.rated]);
    };
    expect(await listed(true)).toEqual([[again, true]]);
    expect(await listed(false)).toEqual([[matchId, false]]);
  });

  it('refuses a finished match: MATCH_NOT_LIVE', async () => {
    const { s, tournamentId } = await drawnFour();
    const r = await recordFixtureResult(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      outcome: { kind: 'played', winner: 'A', games: [[11, 2]] },
      confirmation: { confirmed: true },
    });
    if (!r.ok) throw new Error(r.error.code);
    const matchId = r.value.value.id;
    const h = await history(s, tournamentId);
    expect(await voidIt(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('MATCH_NOT_LIVE', { matchId, status: 'finished' }),
    });
    expect(await storedMatch(s, matchId)).toMatchObject({ status: 'finished' });
    expect(await history(s, tournamentId)).toBe(h);
  });

  it('refuses a fixture whose only match is voided already: MATCH_NOT_LIVE', async () => {
    const { s, tournamentId } = await drawnFour();
    const matchId = await start(s, tournamentId, 'ko-r1-m1');
    await voidIt(s, tournamentId, 'ko-r1-m1');
    expect(await voidIt(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('MATCH_NOT_LIVE', { matchId, status: 'voided' }),
    });
  });

  it.each([
    ['a fixture without a match', { fixtureId: 'ko-r1-m2', reason: 'no-match', status: 'ready' }],
    ['an unknown fixture', { fixtureId: 'ko-r9-m9', reason: 'unknown-fixture', status: 'unknown' }],
  ] as const)('refuses %s: FIXTURE_NOT_READY', async (_name, details) => {
    const { s, tournamentId } = await drawnFour();
    expect(await voidIt(s, tournamentId, details.fixtureId)).toEqual({
      ok: false,
      error: appError('FIXTURE_NOT_READY', details),
    });
  });

  it('refuses a cancelled tournament: TOURNAMENT_NOT_DRAWN', async () => {
    const { s, tournamentId } = await drawnFour();
    await cancelTournament(s.deps)(s.ctx, { tournamentId });
    expect(await voidIt(s, tournamentId, 'ko-r1-m1')).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId, status: 'cancelled' }),
    });
  });

  it('loses to the batch that ends the match committed after it read', async () => {
    const { s, tournamentId } = await drawnFour();
    const matchId = await start(s, tournamentId, 'ko-r1-m1');
    const held = holdNextCommit(s.deps.store);
    const voiding = voidFixtureMatch({ ...s.deps, store: held.store })(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
    });
    await held.committing;
    const ended = await appendEvents(s.deps)(s.ctx, {
      matchId,
      events: batch(1, points('A', 11)),
      confirmation: { confirmed: true },
    });
    expect(ended.ok).toBe(true);
    held.release();
    expect(await voiding).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [
          { kind: 'match', id: matchId },
          { kind: 'tournamentHistory', id: tournamentId },
        ],
      }),
    });
    expect(await storedMatch(s, matchId)).toMatchObject({ status: 'finished' });
  });
});
