import { describe, expect, it } from 'vitest';
import { removeMember } from '../../leagues/commands/remove-member.command.js';
import { appError } from '../../shared/app-core-error.js';
import {
  BO1,
  commitsTogether,
  holdNextCommit,
  leagueWithTwo,
  OPPONENT_ID,
} from '../../testing/match-fixtures.js';
import { ACTOR_ID, seedPlayer } from '../../testing/use-case-setup.js';
import { startMatch } from './start-match.command.js';

const input = (leagueId: string) => ({
  leagueId,
  a: ACTOR_ID,
  b: OPPONENT_ID,
  firstServer: 'B',
  leftSide: 'A',
});

describe('startMatch (MT-1)', () => {
  it('stores a live match with the league rules and match.started as seq 1', async () => {
    const s = await leagueWithTwo();
    s.clock.advance(100);
    const r = await startMatch(s.deps)(s.ctx, input(s.leagueId));
    if (!r.ok) throw new Error(r.error.code);
    const view = r.value.value;
    expect(view).toMatchObject({
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      rules: { gamesToWin: 3, pointsPerGame: 11 },
      rated: true,
      mode: 'live',
      status: 'live',
      outcome: null,
      playedAt: s.clock.now(),
      endedAt: null,
      confirmation: null,
      state: { status: 'in-progress', server: 'B', receiver: 'A', leftEnd: 'A', current: [0, 0] },
    });
    expect(r.value.events).toEqual([]);
    const { match, events } = await s.deps.store.read(async (tx) => ({
      match: await tx.get('match', view.id),
      events: await tx.byIndex('matchEvent', 'byMatch', view.id),
    }));
    expect(match).toMatchObject({
      version: 1,
      players: [ACTOR_ID, OPPONENT_ID],
      deletedAt: null,
      createdAt: s.clock.now(),
    });
    expect(events).toEqual([
      expect.objectContaining({
        seq: 1,
        event: { type: 'match.started', firstServer: 'B', sides: { left: 'A' } },
        recordedAt: s.clock.now(),
        version: 1,
      }),
    ]);
    expect(s.logger.lines.filter((l) => l.level === 'info').at(-1)).toEqual({
      level: 'info',
      event: 'match.started',
      fields: { matchId: view.id, leagueId: s.leagueId },
    });
  });

  it('takes given rules and a friendly flag', async () => {
    const s = await leagueWithTwo();
    const r = await startMatch(s.deps)(s.ctx, { ...input(s.leagueId), rules: BO1, rated: false });
    expect(r).toMatchObject({ ok: true, value: { value: { rules: BO1, rated: false } } });
  });

  it('rejects invalid rules with the field', async () => {
    const s = await leagueWithTwo();
    const r = await startMatch(s.deps)(s.ctx, {
      ...input(s.leagueId),
      rules: { ...BO1, gamesToWin: 9 },
    });
    expect(r).toEqual({ ok: false, error: appError('RULES_INVALID', { field: 'gamesToWin' }) });
  });

  it('rejects the same player on both sides', async () => {
    const s = await leagueWithTwo();
    const r = await startMatch(s.deps)(s.ctx, { ...input(s.leagueId), b: ACTOR_ID });
    expect(r).toEqual({ ok: false, error: appError('SAME_PLAYER', { playerId: ACTOR_ID }) });
  });

  it('rejects a player who is not a member, or no longer one', async () => {
    const s = await leagueWithTwo();
    const outsider = await seedPlayer(s.deps, 3);
    expect(await startMatch(s.deps)(s.ctx, { ...input(s.leagueId), a: outsider })).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: outsider }),
    });
    await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: OPPONENT_ID });
    expect(await startMatch(s.deps)(s.ctx, input(s.leagueId))).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: OPPONENT_ID }),
    });
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await startMatch(s.deps)(s.ctx, input(leagueId))).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });

  it('rejects a bad side as VALIDATION_FAILED and writes nothing', async () => {
    const s = await leagueWithTwo();
    const r = await startMatch(s.deps)(s.ctx, { ...input(s.leagueId), firstServer: 'C' });
    expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
    expect(await s.deps.store.read((tx) => tx.all('match'))).toEqual([]);
  });
});

describe('startMatch: races with the memberships it requires (MT-1)', () => {
  it.each([
    ['A', ACTOR_ID],
    ['B', OPPONENT_ID],
  ])(
    'a removal of %s that commits between the read and the commit makes the start conflict',
    async (_side, playerId) => {
      const s = await leagueWithTwo();
      const held = holdNextCommit(s.deps.store);
      const started = startMatch({ ...s.deps, store: held.store })(s.ctx, input(s.leagueId));
      await held.committing;
      const removed = await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
      expect(removed.ok).toBe(true);
      held.release();
      expect(await started).toMatchObject({
        ok: false,
        error: {
          code: 'CONCURRENT_MODIFICATION',
          details: { conflicts: [{ kind: 'membership' }] },
        },
      });
      expect(await s.deps.store.read((tx) => tx.all('match'))).toEqual([]);
      expect(await s.deps.store.read((tx) => tx.all('matchEvent'))).toEqual([]);
    },
  );

  it('two starts with the same players from one snapshot both commit (memberships only read)', async () => {
    const s = await leagueWithTwo();
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [first, second] = await Promise.all([
      startMatch(deps)(s.ctx, input(s.leagueId)),
      startMatch(deps)(s.ctx, input(s.leagueId)),
    ]);
    expect([first.ok, second.ok]).toEqual([true, true]);
    expect(await s.deps.store.read((tx) => tx.all('match'))).toHaveLength(2);
  });
});
