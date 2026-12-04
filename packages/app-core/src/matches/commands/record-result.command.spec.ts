import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { removeMember } from '../../leagues/commands/remove-member.command.js';
import { ChangeSet } from '../../shared/change-set.js';
import {
  BO1,
  holdNextCommit,
  J3_OUTCOME,
  leagueWithTwo,
  OPPONENT_ID,
  recordJ3,
} from '../../testing/match-fixtures.js';
import { ACTOR_ID, seedPlayer } from '../../testing/use-case-setup.js';
import { recordResult } from './record-result.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const confirmed = { confirmation: { confirmed: true } } as const;
const input = (s: Setup, patch: Record<string, unknown> = {}) => ({
  leagueId: s.leagueId,
  a: ACTOR_ID,
  b: OPPONENT_ID,
  rated: true,
  outcome: J3_OUTCOME,
  ...confirmed,
  ...patch,
});
const stored = (s: Setup, matchId: string) =>
  s.deps.store.read(async (tx) => ({
    match: await tx.get('match', matchId),
    history: await tx.get('leagueHistory', s.leagueId),
  }));
const lastInfo = (s: Setup) => s.logger.lines.filter((l) => l.level === 'info').at(-1);

describe('recordResult (MT-2, MT-3, MT-7)', () => {
  it("records J3's 3:1, 11-7 9-11 11-5 11-8: finished, confirmed, watermark, event and log", async () => {
    const s = await leagueWithTwo();
    s.clock.advance(10);
    const r = await recordResult(s.deps)(s.ctx, input(s));
    if (!r.ok) throw new Error(r.error.code);
    const view = r.value.value;
    const confirmation = { by: ACTOR_ID, at: s.clock.now() };
    expect(view).toMatchObject({
      leagueId: s.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      rated: true,
      mode: 'after-the-fact',
      status: 'finished',
      outcome: J3_OUTCOME,
      playedAt: s.clock.now(),
      confirmation,
      rules: { gamesToWin: 3, pointsPerGame: 11 },
    });
    expect(view).not.toHaveProperty('state');
    expect(r.value.events).toEqual([
      { type: 'MatchFinished', leagueId: s.leagueId, matchId: view.id },
    ]);
    const { match, history } = await stored(s, view.id);
    expect(match).toMatchObject({ ...view, deletedAt: null, version: 1 });
    expect(history).toMatchObject({ version: 1 });
    expect(lastInfo(s)).toEqual({
      level: 'info',
      event: 'match.finished',
      fields: { matchId: view.id, leagueId: s.leagueId, status: 'finished', rated: true },
    });
  });

  it('keeps a given playedAt and given rules', async () => {
    const s = await leagueWithTwo();
    const outcome = { kind: 'played', winner: 'B', games: [[3, 11]] };
    const r = await recordResult(s.deps)(s.ctx, input(s, { playedAt: 42, rules: BO1, outcome }));
    expect(r).toMatchObject({ ok: true, value: { value: { playedAt: 42, rules: BO1, outcome } } });
  });

  it('accepts 11-9 11-9 11-9 in a best of five', async () => {
    const s = await leagueWithTwo();
    const outcome = {
      kind: 'played',
      winner: 'A',
      games: [
        [11, 9],
        [11, 9],
        [11, 9],
      ],
    };
    const r = await recordResult(s.deps)(s.ctx, input(s, { outcome }));
    expect(r).toMatchObject({ ok: true, value: { value: { outcome } } });
  });

  it('rejects 11-10 as RESULT_INVALID and writes nothing', async () => {
    const s = await leagueWithTwo();
    const outcome = { kind: 'played', winner: 'A', games: [[11, 10]] };
    const r = await recordResult(s.deps)(s.ctx, input(s, { outcome }));
    expect(r).toEqual({
      ok: false,
      error: appError('RESULT_INVALID', { game: 0, problem: 'margin' }),
    });
    expect(await s.deps.store.read((tx) => tx.all('match'))).toEqual([]);
  });

  it('records a friendly match without touching the watermark', async () => {
    const s = await leagueWithTwo();
    const id = await recordJ3(s, { rated: false });
    expect((await stored(s, id)).history).toBeUndefined();
    expect(lastInfo(s)?.fields).toMatchObject({ rated: false });
  });

  it('records a walkover as finished, rated but not ratable: no watermark bump', async () => {
    const s = await leagueWithTwo();
    const id = await recordJ3(s, { outcome: { kind: 'walkover', winner: 'B' } });
    const { match, history } = await stored(s, id);
    expect(match).toMatchObject({ status: 'finished', rated: true });
    expect(history).toBeUndefined();
  });

  it('bumps an existing watermark', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    const id = await recordJ3(s);
    expect((await stored(s, id)).history).toMatchObject({ version: 2 });
  });

  it('requires the MT-7 confirmation', async () => {
    const s = await leagueWithTwo();
    const r = await recordResult(s.deps)(s.ctx, input(s, { confirmation: undefined }));
    expect(r).toEqual({ ok: false, error: appError('CONFIRMATION_REQUIRED') });
  });

  it('rejects the same player on both sides', async () => {
    const s = await leagueWithTwo();
    const r = await recordResult(s.deps)(s.ctx, input(s, { b: ACTOR_ID }));
    expect(r).toEqual({ ok: false, error: appError('SAME_PLAYER', { playerId: ACTOR_ID }) });
  });

  it('rejects a player who is not an active member', async () => {
    const s = await leagueWithTwo();
    const stranger = await seedPlayer(s.deps, 7);
    const r = await recordResult(s.deps)(s.ctx, input(s, { b: stranger }));
    expect(r).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: stranger }),
    });
    const ra = await recordResult(s.deps)(s.ctx, input(s, { a: stranger }));
    expect(ra).toMatchObject({ ok: false, error: { code: 'NOT_A_MEMBER' } });
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    const r = await recordResult(s.deps)(s.ctx, input(s, { leagueId }));
    expect(r).toEqual({ ok: false, error: appError('LEAGUE_NOT_FOUND', { leagueId }) });
  });

  it('rejects invalid rules', async () => {
    const s = await leagueWithTwo();
    const r = await recordResult(s.deps)(s.ctx, input(s, { rules: { ...BO1, gamesToWin: 0 } }));
    expect(r).toMatchObject({ ok: false, error: { code: 'RULES_INVALID' } });
  });

  it('rejects an invalid input before reading', async () => {
    const s = await leagueWithTwo();
    const r = await recordResult(s.deps)(s.ctx, input(s, { outcome: { kind: 'draw' } }));
    expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
  });

  it('throws STORAGE_CORRUPTED when a member has no player record', async () => {
    const s = await leagueWithTwo();
    await s.deps.store.commit(ChangeSet.empty.remove('player', OPPONENT_ID, 1));
    await expect(recordResult(s.deps)(s.ctx, input(s))).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: OPPONENT_ID },
    });
  });
});

describe('recordResult: races with the memberships it requires (MT-2)', () => {
  it.each([
    ['A', ACTOR_ID],
    ['B', OPPONENT_ID],
  ])(
    'a removal of %s that commits between the read and the commit makes the result conflict',
    async (_side, playerId) => {
      const s = await leagueWithTwo();
      const held = holdNextCommit(s.deps.store);
      const recorded = recordResult({ ...s.deps, store: held.store })(s.ctx, input(s));
      await held.committing;
      const removed = await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
      expect(removed.ok).toBe(true);
      held.release();
      expect(await recorded).toMatchObject({
        ok: false,
        error: {
          code: 'CONCURRENT_MODIFICATION',
          details: { conflicts: [{ kind: 'membership' }] },
        },
      });
      const after = await s.deps.store.read(async (tx) => ({
        matches: await tx.all('match'),
        history: await tx.get('leagueHistory', s.leagueId),
      }));
      expect(after).toEqual({ matches: [], history: undefined });
    },
  );
});
