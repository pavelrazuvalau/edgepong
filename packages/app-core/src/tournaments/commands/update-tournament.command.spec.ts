import type { StageId } from '@edgepong/domain/tournament';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { commitsTogether, leagueWithTwo, OPPONENT_ID } from '../../testing/match-fixtures.js';
import {
  draftWith,
  drawDirectly,
  KNOCKOUT_THIRD_PLACE_PLAN,
} from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { createTournament } from './create-tournament.command.js';
import { updateTournament } from './update-tournament.command.js';

const stored = (s: Awaited<ReturnType<typeof leagueWithTwo>>, id: string) =>
  s.deps.store.read((tx) => tx.get('tournament', id));

describe('updateTournament', () => {
  it('replaces the given fields of a draft and bumps its version', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    s.clock.advance(5);
    const result = await updateTournament(s.deps)(s.ctx, {
      tournamentId,
      name: ' Spring Cup ',
      startsOn: '2027-03-01',
      endsOn: '2027-03-02',
      rated: false,
      plan: KNOCKOUT_THIRD_PLACE_PLAN,
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: {
          id: tournamentId,
          name: 'Spring Cup',
          startsOn: '2027-03-01',
          endsOn: '2027-03-02',
          rated: false,
          plan: KNOCKOUT_THIRD_PLACE_PLAN,
          version: '2.0',
        },
        events: [],
      },
    });
    expect(await stored(s, tournamentId)).toMatchObject({
      version: 2,
      name: 'Spring Cup',
      updatedAt: s.clock.now(),
    });
  });

  it('keeps the fields not given', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const before = await stored(s, tournamentId);
    await updateTournament(s.deps)(s.ctx, { tournamentId, rated: false });
    expect(await stored(s, tournamentId)).toMatchObject({
      name: before?.name,
      plan: before?.plan,
      rated: false,
    });
  });

  it('clears a date given as null and keeps the other', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const dates = { startsOn: '2027-03-01', endsOn: '2027-03-02' };
    expect((await updateTournament(s.deps)(s.ctx, { tournamentId, ...dates })).ok).toBe(true);
    const r = await updateTournament(s.deps)(s.ctx, { tournamentId, endsOn: null });
    expect(r).toMatchObject({
      ok: true,
      value: { value: { startsOn: '2027-03-01', endsOn: null, version: '3.0' } },
    });
    expect(await stored(s, tournamentId)).toMatchObject({
      startsOn: '2027-03-01',
      endsOn: null,
      version: 3,
    });
  });

  it('with no field to change returns the current view and commits nothing', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [ACTOR_ID]);
    const result = await updateTournament(s.deps)(s.ctx, { tournamentId });
    expect(result).toMatchObject({
      ok: true,
      value: { value: { id: tournamentId, version: '2.0', entries: [{ playerId: ACTOR_ID }] } },
    });
    expect(await stored(s, tournamentId)).toMatchObject({ version: 2 });
  });

  it('rejects an unknown tournament, also with no field to change', async () => {
    const s = await leagueWithTwo();
    const tournamentId = '00000000-0009-7000-8000-000000000009';
    for (const patch of [{}, { rated: false }]) {
      expect(await updateTournament(s.deps)(s.ctx, { tournamentId, ...patch })).toEqual({
        ok: false,
        error: appError('TOURNAMENT_NOT_FOUND', { tournamentId }),
      });
    }
  });

  it('rejects a drawn tournament, also with no field to change', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    await drawDirectly(s.deps, tournamentId, [ACTOR_ID, OPPONENT_ID]);
    for (const patch of [{}, { name: 'New' }]) {
      expect(await updateTournament(s.deps)(s.ctx, { tournamentId, ...patch })).toEqual({
        ok: false,
        error: appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status: 'drawn' }),
      });
    }
    expect(await stored(s, tournamentId)).toMatchObject({ version: 4, name: 'Cup' });
  });

  it('rejects an invalid plan with the domain details and writes nothing', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const plan = { stages: [{ stageId: 'ko', formatId: 'nope', config: {} }] };
    expect(await updateTournament(s.deps)(s.ctx, { tournamentId, plan })).toEqual({
      ok: false,
      error: appError('PLAN_INVALID', { stageId: 'ko' as StageId, reason: 'unknown-format' }),
    });
    expect(await stored(s, tournamentId)).toMatchObject({ version: 1 });
  });

  describe('dates', () => {
    const datedDraft = async () => {
      const s = await leagueWithTwo();
      const created = await createTournament(s.deps)(s.ctx, {
        leagueId: s.leagueId,
        name: 'Cup',
        startsOn: '2026-12-05',
        endsOn: '2026-12-06',
        rated: true,
        plan: KNOCKOUT_THIRD_PLACE_PLAN,
      });
      if (!created.ok) throw new Error(created.error.code);
      return { ...s, tournamentId: created.value.value.id };
    };

    it.each([
      ['startsOn after the stored endsOn', { startsOn: '2026-12-07' }, 'startsOn'],
      ['endsOn before the stored startsOn', { endsOn: '2026-12-04' }, 'endsOn'],
      ['both given out of order', { startsOn: '2026-12-09', endsOn: '2026-12-08' }, 'endsOn'],
    ])('rejects %s as VALIDATION_FAILED on that field', async (_name, patch, path) => {
      const s = await datedDraft();
      expect(
        await updateTournament(s.deps)(s.ctx, { tournamentId: s.tournamentId, ...patch }),
      ).toEqual({
        ok: false,
        error: appError('VALIDATION_FAILED', { issues: [{ path, issue: 'custom' }] }),
      });
      expect(await stored(s, s.tournamentId)).toMatchObject({ version: 1 });
    });

    it('accepts one date moved within the stored other one', async () => {
      const s = await datedDraft();
      const result = await updateTournament(s.deps)(s.ctx, {
        tournamentId: s.tournamentId,
        startsOn: '2026-12-06',
      });
      expect(result).toMatchObject({
        ok: true,
        value: { value: { startsOn: '2026-12-06', endsOn: '2026-12-06' } },
      });
    });

    it('accepts a date when the other one is not set', async () => {
      const s = await leagueWithTwo();
      const tournamentId = await draftWith(s, []);
      expect(
        await updateTournament(s.deps)(s.ctx, { tournamentId, endsOn: '2026-01-01' }),
      ).toMatchObject({ ok: true, value: { value: { startsOn: null, endsOn: '2026-01-01' } } });
    });
  });

  it('reports CONCURRENT_MODIFICATION when two updates are decided from one snapshot', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [a, b] = await Promise.all([
      updateTournament(deps)(s.ctx, { tournamentId, name: 'A' }),
      updateTournament(deps)(s.ctx, { tournamentId, name: 'B' }),
    ]);
    expect(a.ok).toBe(true);
    expect(b).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
  });
});
