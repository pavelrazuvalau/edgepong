import type { StageId } from '@edgepong/domain/tournament';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { leagueWithTwo } from '../../testing/match-fixtures.js';
import { KNOCKOUT_PLAN } from '../../testing/tournament-fixtures.js';
import { createTournament } from './create-tournament.command.js';

const KO = 'ko' as StageId;

const input = (leagueId: string) => ({
  leagueId,
  name: '  Winter Cup ',
  startsOn: '2026-12-05',
  endsOn: '2026-12-06',
  rated: true,
  plan: KNOCKOUT_PLAN,
});

describe('createTournament', () => {
  it('creates a draft with the trimmed name, the dates and the plan as given', async () => {
    const s = await leagueWithTwo();
    const result = await createTournament(s.deps)(s.ctx, input(s.leagueId));
    if (!result.ok) throw new Error(result.error.code);
    const view = result.value.value;
    expect(view).toEqual({
      id: view.id,
      leagueId: s.leagueId,
      name: 'Winter Cup',
      startsOn: '2026-12-05',
      endsOn: '2026-12-06',
      rated: true,
      status: 'draft',
      complete: false,
      version: '1.0',
      plan: KNOCKOUT_PLAN,
      entries: [],
      stages: [],
      finalStandings: [],
    });
    expect(result.value.events).toEqual([]);
    const stored = await s.deps.store.read((tx) => tx.get('tournament', view.id));
    expect(stored).toMatchObject({
      version: 1,
      status: 'draft',
      draw: null,
      createdBy: ACTOR_ID,
      createdAt: s.clock.now(),
      updatedAt: s.clock.now(),
    });
  });

  it('stores missing dates as null', async () => {
    const s = await leagueWithTwo();
    const { leagueId, name, rated, plan } = input(s.leagueId);
    const result = await createTournament(s.deps)(s.ctx, { leagueId, name, rated, plan });
    expect(result).toMatchObject({ ok: true, value: { value: { startsOn: null, endsOn: null } } });
  });

  it('logs tournament.created with the ids only, never the name', async () => {
    const s = await leagueWithTwo();
    const result = await createTournament(s.deps)(s.ctx, input(s.leagueId));
    if (!result.ok) throw new Error(result.error.code);
    const line = s.logger.lines.find((l) => l.event === 'tournament.created');
    expect(line).toEqual({
      level: 'info',
      event: 'tournament.created',
      fields: { tournamentId: result.value.value.id, leagueId: s.leagueId },
    });
    expect(JSON.stringify(s.logger.lines)).not.toContain('Winter Cup');
  });

  it('rejects an unknown league and writes nothing', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await createTournament(s.deps)(s.ctx, input(leagueId))).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
    expect(await s.deps.store.read((tx) => tx.all('tournament'))).toEqual([]);
    expect(s.logger.lines.some((l) => l.event === 'tournament.created')).toBe(false);
  });

  it('rejects a plan with an unknown format with the domain details', async () => {
    const s = await leagueWithTwo();
    const plan = { stages: [{ stageId: 'ko', formatId: 'swiss', config: {} }] };
    expect(await createTournament(s.deps)(s.ctx, { ...input(s.leagueId), plan })).toEqual({
      ok: false,
      error: appError('PLAN_INVALID', { stageId: KO, reason: 'unknown-format' }),
    });
    expect(await s.deps.store.read((tx) => tx.all('tournament'))).toEqual([]);
  });

  it('rejects a stage config its format refuses, naming the field', async () => {
    const s = await leagueWithTwo();
    const plan = {
      stages: [{ stageId: 'ko', formatId: 'single-elimination', config: { thirdPlace: 1 } }],
    };
    expect(await createTournament(s.deps)(s.ctx, { ...input(s.leagueId), plan })).toEqual({
      ok: false,
      error: appError('PLAN_INVALID', { stageId: KO, reason: 'config', field: 'thirdPlace' }),
    });
  });

  it('rejects endsOn before startsOn as VALIDATION_FAILED on endsOn', async () => {
    const s = await leagueWithTwo();
    const bad = { ...input(s.leagueId), startsOn: '2026-12-06', endsOn: '2026-12-05' };
    expect(await createTournament(s.deps)(s.ctx, bad)).toEqual({
      ok: false,
      error: appError('VALIDATION_FAILED', { issues: [{ path: 'endsOn', issue: 'custom' }] }),
    });
    expect(await s.deps.store.read((tx) => tx.all('tournament'))).toEqual([]);
  });

  it('accepts a one-day tournament', async () => {
    const s = await leagueWithTwo();
    const oneDay = { ...input(s.leagueId), endsOn: '2026-12-05' };
    expect((await createTournament(s.deps)(s.ctx, oneDay)).ok).toBe(true);
  });

  it('rejects a date that is no calendar day as VALIDATION_FAILED', async () => {
    const s = await leagueWithTwo();
    const bad = { ...input(s.leagueId), startsOn: '2026-02-29' };
    expect(await createTournament(s.deps)(s.ctx, bad)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED', details: { issues: [{ path: 'startsOn' }] } },
    });
  });
});
