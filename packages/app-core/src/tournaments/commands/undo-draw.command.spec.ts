import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { commitVoid, seedLinkedMatch } from '../../testing/linked-matches.js';
import { BO1, commitsTogether, holdNextCommit, OPPONENT_ID } from '../../testing/match-fixtures.js';
import { overwrite } from '../../testing/rating-fixtures.js';
import {
  draftWith,
  drawDirectly,
  leagueWith,
  patchEntry,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { cancelTournament } from './cancel-tournament.command.js';
import { drawTournament } from './draw-tournament.command.js';
import { startFixtureMatch } from './start-fixture-match.command.js';
import { undoDraw } from './undo-draw.command.js';

type Setup = Awaited<ReturnType<typeof leagueWith>>;

const TWO = [ACTOR_ID, OPPONENT_ID];

const stored = (s: Setup, id: string) => s.deps.store.read((tx) => tx.get('tournament', id));
const entriesOf = (s: Setup, id: string) =>
  s.deps.store.read((tx) => tx.byIndex('tournamentEntry', 'byTournament', id));

async function drawn(s: Setup): Promise<string> {
  const tournamentId = await draftWith(s, TWO);
  const r = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' });
  if (!r.ok) throw new Error(r.error.code);
  return tournamentId;
}

/** A linked match of the only fixture of a two-player knockout: live unless `finished`. */
const linkedMatch = (s: Setup, tournamentId: string, finished = false) =>
  seedLinkedMatch(s.deps, {
    leagueId: s.leagueId,
    a: ACTOR_ID,
    b: OPPONENT_ID,
    rules: BO1,
    rated: true,
    link: { tournamentId, fixtureId: 'ko-r1-m1' },
    now: s.clock.now(),
    ...(finished ? { outcome: { kind: 'walkover', winner: 'A' } as const } : {}),
  });

describe('undoDraw (spec 4b §5.1)', () => {
  it('makes a drawn tournament without matches a draft again: seeds and draw cleared', async () => {
    const s = await leagueWith(2);
    const tournamentId = await drawn(s);
    const before = await stored(s, tournamentId);
    s.clock.advance(3);
    const result = await undoDraw(s.deps)(s.ctx, { tournamentId });
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: {
          id: tournamentId,
          status: 'draft',
          stages: [],
          version: `${(before?.version ?? 0) + 1}.0`,
          entries: [
            { playerId: ACTOR_ID, seed: null, withdrawn: false },
            { playerId: OPPONENT_ID, seed: null, withdrawn: false },
          ],
        },
        events: [],
      },
    });
    expect(await stored(s, tournamentId)).toMatchObject({
      status: 'draft',
      draw: null,
      updatedAt: s.clock.now(),
    });
    expect((await entriesOf(s, tournamentId)).map((e) => e.seed)).toEqual([null, null]);
    expect(s.logger.lines.filter((l) => l.event === 'tournament.draw_undone')).toEqual([
      {
        level: 'info',
        event: 'tournament.draw_undone',
        fields: { tournamentId, leagueId: s.leagueId },
      },
    ]);
  });

  it('clears a withdrawal made without any match: a draft entry is never withdrawn', async () => {
    const s = await leagueWith(2);
    const tournamentId = await drawn(s);
    await patchEntry(s.deps, tournamentId, OPPONENT_ID, { withdrawnAt: s.clock.now() });
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId })).toMatchObject({ ok: true });
    expect((await entriesOf(s, tournamentId)).map((e) => e.withdrawnAt)).toEqual([null, null]);
  });

  it('can be drawn again after the undo', async () => {
    const s = await leagueWith(2);
    const tournamentId = await drawn(s);
    expect((await undoDraw(s.deps)(s.ctx, { tournamentId })).ok).toBe(true);
    const again = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' });
    expect(again).toMatchObject({ ok: true, value: { value: { status: 'drawn' } } });
  });

  // Review Focus (plan 4b): a voided match still counts as "has a match" (spec 4b §5.1).
  it('rejects the undo after a match was started then voided: TOURNAMENT_HAS_MATCHES', async () => {
    const s = await leagueWith(2);
    const tournamentId = await drawn(s);
    const match = await linkedMatch(s, tournamentId);
    await commitVoid(s.deps, match.id, s.clock.now());
    const before = await stored(s, tournamentId);
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_HAS_MATCHES', { tournamentId, matchCount: 1 }),
    });
    expect(await stored(s, tournamentId)).toEqual(before);
    expect(s.logger.lines.some((l) => l.event === 'tournament.draw_undone')).toBe(false);
  });

  it('counts a deleted linked match too, and a live and a finished one', async () => {
    const s = await leagueWith(2);
    const tournamentId = await drawn(s);
    const deleted = await linkedMatch(s, tournamentId, true);
    await overwrite(s.deps.store, 'match', deleted.id, { deletedAt: s.clock.now() });
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_HAS_MATCHES', { tournamentId, matchCount: 1 }),
    });
    await linkedMatch(s, tournamentId);
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_HAS_MATCHES', { tournamentId, matchCount: 2 }),
    });
  });

  it('rejects a draft and a cancelled tournament with TOURNAMENT_NOT_DRAWN', async () => {
    const s = await leagueWith(2);
    const draft = await draftWith(s, TWO);
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId: draft })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId: draft, status: 'draft' }),
    });
    const tournamentId = await drawn(s);
    expect((await cancelTournament(s.deps)(s.ctx, { tournamentId })).ok).toBe(true);
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAWN', { tournamentId, status: 'cancelled' }),
    });
  });

  it('rejects an unknown tournament', async () => {
    const s = await leagueWith(2);
    const ghost = '00000000-0009-7000-8000-000000000009';
    expect(await undoDraw(s.deps)(s.ctx, { tournamentId: ghost })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: ghost }),
    });
  });

  it('conflicts with a concurrent change of the tournament decided from the same snapshot', async () => {
    const s = await leagueWith(2);
    const tournamentId = await draftWith(s, TWO);
    await drawDirectly(s.deps, tournamentId, TWO);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const results = await Promise.all([
      undoDraw(deps)(s.ctx, { tournamentId }),
      cancelTournament(deps)(s.ctx, { tournamentId }),
    ]);
    // The commits run in arrival order: whichever comes second lost the snapshot it decided from.
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
  });

  it('loses to a fixture match started after it read: CONCURRENT_MODIFICATION', async () => {
    const s = await leagueWith(2);
    const tournamentId = await draftWith(s, TWO);
    await drawDirectly(s.deps, tournamentId, TWO);
    const held = holdNextCommit(s.deps.store);
    const undoing = undoDraw({ ...s.deps, store: held.store })(s.ctx, { tournamentId });
    await held.committing;
    const started = await startFixtureMatch(s.deps)(s.ctx, {
      tournamentId,
      fixtureId: 'ko-r1-m1',
      firstServer: 'A',
      leftSide: 'A',
    });
    expect(started.ok).toBe(true);
    const before = await stored(s, tournamentId);
    held.release();
    expect(await undoing).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
    expect(await stored(s, tournamentId)).toEqual(before);
  });
});
