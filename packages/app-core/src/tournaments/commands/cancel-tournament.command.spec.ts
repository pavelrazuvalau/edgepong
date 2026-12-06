import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { seedLinkedMatch } from '../../testing/linked-matches.js';
import { BO1, holdNextCommit, OPPONENT_ID } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  leagueWith,
  memberId,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { getTournament } from '../queries/get-tournament.query.js';
import { addEntry } from './add-entry.command.js';
import { cancelTournament } from './cancel-tournament.command.js';
import { startFixtureMatch } from './start-fixture-match.command.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const FOUR = [ACTOR_ID, OPPONENT_ID, memberId(3), memberId(4)];

const stored = (s: Setup, kind: 'tournament' | 'match', id: string) =>
  s.deps.store.read((tx) => tx.get(kind, id));

/** A drawn 4-player knockout (seeds in `FOUR` order): `ko-r1-m1` is 1 v 4, `ko-r1-m2` is 2 v 3. */
async function drawnFour(s: Setup): Promise<string> {
  const tournamentId = await draftWith(s, FOUR);
  await drawDirectly(s.deps, tournamentId, FOUR);
  return tournamentId;
}

const linked = (s: Setup, tournamentId: string, fixtureId: string, a: string, b: string) => ({
  leagueId: s.leagueId,
  a,
  b,
  rules: BO1,
  rated: true,
  link: { tournamentId, fixtureId },
  now: s.clock.now(),
});

describe('cancelTournament (spec 4b §5.1)', () => {
  it('voids a live linked match, keeps a finished one, and still projects read-only', async () => {
    const s = await leagueWith(4);
    const tournamentId = await drawnFour(s);
    const finished = await seedLinkedMatch(s.deps, {
      ...linked(s, tournamentId, 'ko-r1-m1', ACTOR_ID, memberId(4)),
      outcome: { kind: 'played', winner: 'A', games: [[11, 4]] },
    });
    const live = await seedLinkedMatch(
      s.deps,
      linked(s, tournamentId, 'ko-r1-m2', OPPONENT_ID, memberId(3)),
    );
    s.clock.advance(9);

    const result = await cancelTournament(s.deps)(s.ctx, { tournamentId });
    expect(result).toMatchObject({
      ok: true,
      value: { value: { id: tournamentId, status: 'cancelled' }, events: [] },
    });
    expect(await stored(s, 'match', live.id)).toMatchObject({
      status: 'voided',
      updatedAt: s.clock.now(),
    });
    expect(await stored(s, 'match', finished.id)).toMatchObject({ status: 'finished' });
    expect(await stored(s, 'tournament', tournamentId)).toMatchObject({
      status: 'cancelled',
      draw: { method: 'manual' },
    });

    const view = await getTournament(s.deps)(s.ctx, { tournamentId });
    if (!view.ok) throw new Error(view.error.code);
    expect(view.value).toMatchObject({ status: 'cancelled', complete: false });
    expect(result).toMatchObject({ ok: true, value: { value: view.value } });
    const fixtures = view.value.stages[0]?.fixtures ?? [];
    expect(fixtures.find((f) => f.id === 'ko-r1-m1')).toMatchObject({ status: 'done' });
    // The voided match frees its fixture: the projection shows it pending again, but nothing can be played.
    expect(fixtures.find((f) => f.id === 'ko-r1-m2')).toMatchObject({
      status: 'ready',
      matchId: live.id,
      matchStatus: 'voided',
    });
    expect(await addEntry(s.deps)(s.ctx, { tournamentId, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status: 'cancelled' }),
    });
  });

  it('moves the tournament version and the match watermark once', async () => {
    const s = await leagueWith(4);
    const tournamentId = await drawnFour(s);
    await seedLinkedMatch(s.deps, linked(s, tournamentId, 'ko-r1-m1', ACTOR_ID, memberId(4)));
    await seedLinkedMatch(s.deps, linked(s, tournamentId, 'ko-r1-m2', OPPONENT_ID, memberId(3)));
    const history = () => s.deps.store.read((tx) => tx.get('tournamentHistory', tournamentId));
    const before = await history();
    const t = await stored(s, 'tournament', tournamentId);
    const result = await cancelTournament(s.deps)(s.ctx, { tournamentId });
    expect((await history())?.version).toBe((before?.version ?? 0) + 1);
    expect(result).toMatchObject({
      ok: true,
      value: { value: { version: `${(t?.version ?? 0) + 1}.${(before?.version ?? 0) + 1}` } },
    });
  });

  it('logs tournament.cancelled and match.voided per voided match, ids only', async () => {
    const s = await leagueWith(4);
    const tournamentId = await drawnFour(s);
    const live = await seedLinkedMatch(
      s.deps,
      linked(s, tournamentId, 'ko-r1-m1', ACTOR_ID, memberId(4)),
    );
    await cancelTournament(s.deps)(s.ctx, { tournamentId });
    expect(
      s.logger.lines.filter(
        (l) => l.event === 'tournament.cancelled' || l.event === 'match.voided',
      ),
    ).toEqual([
      { level: 'info', event: 'match.voided', fields: { matchId: live.id, tournamentId } },
      {
        level: 'info',
        event: 'tournament.cancelled',
        fields: { tournamentId, leagueId: s.leagueId },
      },
    ]);
  });

  it('cancels a drawn tournament without matches', async () => {
    const s = await leagueWith(4);
    const tournamentId = await drawnFour(s);
    const before = (await stored(s, 'tournament', tournamentId))?.version;
    if (before === undefined) throw new Error('no stored tournament');
    // The view version is `<tournament version>.<tournamentHistory>`: the cancel puts the tournament once.
    expect(await cancelTournament(s.deps)(s.ctx, { tournamentId })).toMatchObject({
      ok: true,
      value: { value: { status: 'cancelled', version: `${before + 1}.0` } },
    });
  });

  it('rejects a draft and a cancelled tournament with TOURNAMENT_NOT_DRAWN', async () => {
    const s = await leagueWith(2);
    const draft = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    expect(await cancelTournament(s.deps)(s.ctx, { tournamentId: draft })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId: draft, status: 'draft' }),
    });
    await drawDirectly(s.deps, draft, [ACTOR_ID, OPPONENT_ID]);
    expect((await cancelTournament(s.deps)(s.ctx, { tournamentId: draft })).ok).toBe(true);
    const cancelled = await stored(s, 'tournament', draft);
    expect(await cancelTournament(s.deps)(s.ctx, { tournamentId: draft })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId: draft, status: 'cancelled' }),
    });
    expect(await stored(s, 'tournament', draft)).toEqual(cancelled);
  });

  it('rejects an unknown tournament', async () => {
    const s = await leagueWith(2);
    const ghost = '00000000-0009-7000-8000-000000000009';
    expect(await cancelTournament(s.deps)(s.ctx, { tournamentId: ghost })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: ghost }),
    });
  });

  it('loses to a fixture match started after it read: the live match is never left unvoided', async () => {
    const s = await leagueWith(4);
    const tournamentId = await drawnFour(s);
    const held = holdNextCommit(s.deps.store);
    const cancelling = cancelTournament({ ...s.deps, store: held.store })(s.ctx, { tournamentId });
    await held.committing;
    const started = await startFixtureMatch(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      firstServer: 'A',
      leftSide: 'A',
    });
    if (!started.ok) throw new Error(started.error.code);
    held.release();
    expect(await cancelling).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
    expect(await stored(s, 'tournament', tournamentId)).toMatchObject({ status: 'drawn' });
    expect(await stored(s, 'match', started.value.value.id)).toMatchObject({ status: 'live' });
  });
});
