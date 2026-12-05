import { describe, expect, it, vi } from 'vitest';
import { err, ok, type MatchId, type PlayerId } from '@edgepong/domain';
import { z } from 'zod';
import { appError } from './app-core-error.js';
import { ChangeSet, type RecordDraft } from './change-set.js';
import type { CoreEvent } from './core-event.js';
import { StorageError } from './storage-error.js';
import { defineCommand, defineQuery } from './use-case.js';
import { FakeClock } from '../testing/fake-clock.js';
import { createInMemoryStore } from '../testing/in-memory-store.js';
import { RecordingLogger } from '../testing/recording-logger.js';
import { SequentialIds } from '../testing/sequential-ids.js';

const ctx = { actor: '00000000-0001-7000-8000-000000000001' as PlayerId };
const schema = z.object({ displayName: z.string().min(5) });
const player: RecordDraft<'player'> = {
  id: '00000000-0002-7000-8000-000000000001' as PlayerId,
  displayName: 'Ann',
  color: '#aabbcc',
  initials: 'A',
  accountId: null,
  createdAt: 1,
  updatedAt: 1,
};
const event: CoreEvent = {
  type: 'MatchFinished',
  leagueId: '00000000-0003-7000-8000-000000000001' as CoreEvent['leagueId'],
  matchId: '00000000-0004-7000-8000-000000000001' as MatchId,
};

const setup = () => {
  const logger = new RecordingLogger();
  const clock = new FakeClock();
  const store = createInMemoryStore();
  return { logger, clock, store, deps: { store, clock, ids: new SequentialIds(), logger } };
};
const addPlayer = ChangeSet.empty.put('player', player, null);

describe('defineCommand', () => {
  it('never calls decide for an invalid input and reports paths, not values', async () => {
    const { deps, logger } = setup();
    const decide = vi.fn();
    const result = await defineCommand('players.create', schema, decide)(deps)(ctx, {
      displayName: 'Ann Secret'.slice(0, 3),
    });
    expect(decide).not.toHaveBeenCalled();
    expect(result).toEqual(
      err(appError('VALIDATION_FAILED', { issues: [{ path: 'displayName', issue: 'too_small' }] })),
    );
    expect(logger.lines).toEqual([
      {
        level: 'warn',
        event: 'usecase.rejected',
        fields: {
          useCase: 'players.create',
          durationMs: 0,
          errorCode: 'VALIDATION_FAILED',
          issues: 'displayName:too_small',
        },
      },
    ]);
  });

  it('keeps the offending value out of the log line', async () => {
    const { deps, logger } = setup();
    await defineCommand('players.create', z.object({ displayName: z.number() }), vi.fn())(deps)(
      ctx,
      {
        displayName: 'Ann Secret',
      },
    );
    expect(JSON.stringify(logger.lines)).not.toContain('Ann Secret');
    expect(logger.lines[0]?.fields['issues']).toBe('displayName:invalid_type');
  });

  it('does not commit when decide returns an error', async () => {
    const { deps, store, logger } = setup();
    const commit = vi.spyOn(store, 'commit');
    const error = appError('PLAYER_NOT_FOUND', { playerId: 'p' });
    const run = defineCommand('players.rename', schema, () => Promise.resolve(err(error)))(deps);
    expect(await run(ctx, { displayName: 'Annabelle' })).toEqual(err(error));
    expect(commit).not.toHaveBeenCalled();
    expect(logger.lines.map((l) => [l.level, l.event, l.fields['playerId']])).toEqual([
      ['warn', 'usecase.rejected', 'p'],
    ]);
  });

  it('commits the decision, then returns the value and the events', async () => {
    const { deps, store, logger, clock } = setup();
    const run = defineCommand('players.create', schema, (d, c, input) => {
      clock.advance(5);
      expect(c).toBe(ctx);
      expect(d).toBe(deps);
      return Promise.resolve(ok({ changes: addPlayer, value: input.displayName, events: [event] }));
    })(deps);
    expect(await run(ctx, { displayName: 'Annabelle' })).toEqual(
      ok({ value: 'Annabelle', events: [event] }),
    );
    expect(await store.read((tx) => tx.get('player', player.id))).toMatchObject({ version: 1 });
    expect(logger.lines).toEqual([
      {
        level: 'debug',
        event: 'usecase.completed',
        fields: { useCase: 'players.create', durationMs: 5 },
      },
    ]);
  });

  it('does not commit an empty change set and still returns the value', async () => {
    const { deps, store } = setup();
    const commit = vi.spyOn(store, 'commit');
    const run = defineCommand('things.touch', schema, () =>
      Promise.resolve(ok({ changes: ChangeSet.empty, value: 7, events: [] })),
    )(deps);
    expect(await run(ctx, { displayName: 'Annabelle' })).toEqual(ok({ value: 7, events: [] }));
    expect(commit).not.toHaveBeenCalled();
  });

  it.each([
    ['events', { events: [event] }],
    ['log lines', { events: [], log: [{ event: 'match.deleted', fields: { matchId: 'm' } }] }],
  ] as const)(
    'throws for a decision that changes nothing but reports %s, logged as failed',
    async (_what, extra) => {
      const { deps, store, logger } = setup();
      const commit = vi.spyOn(store, 'commit');
      const run = defineCommand('things.touch', schema, () =>
        Promise.resolve(ok({ changes: ChangeSet.empty, value: 7, ...extra })),
      )(deps);
      await expect(run(ctx, { displayName: 'Annabelle' })).rejects.toThrow(
        'things.touch: a decision with an empty change set must not report events or log lines',
      );
      expect(commit).not.toHaveBeenCalled();
      expect(logger.lines).toEqual([
        {
          level: 'error',
          event: 'usecase.failed',
          fields: {
            useCase: 'things.touch',
            durationMs: 0,
            errorCode: 'INTERNAL_ERROR',
            errorName: 'Error',
          },
        },
      ]);
    },
  );

  it('returns a commit conflict unchanged and no events, logged as rejected', async () => {
    const { deps, store, logger } = setup();
    await store.commit(addPlayer);
    const run = defineCommand('players.create', schema, () =>
      Promise.resolve(ok({ changes: addPlayer, value: 1, events: [event] })),
    )(deps);
    const result = await run(ctx, { displayName: 'Annabelle' });
    expect(result).toEqual(
      err(appError('CONCURRENT_MODIFICATION', { conflicts: [{ kind: 'player', id: player.id }] })),
    );
    expect(logger.lines).toHaveLength(1);
    expect(logger.lines[0]).toMatchObject({
      level: 'warn',
      event: 'usecase.rejected',
      fields: { errorCode: 'CONCURRENT_MODIFICATION', conflicts: `player:${player.id}` },
    });
  });

  it('logs a StorageError thrown by decide as failed and rethrows it unchanged', async () => {
    const { deps, logger } = setup();
    const thrown = new StorageError('STORAGE_CORRUPTED', { kind: 'player' });
    const run = defineCommand('players.create', schema, () => {
      return Promise.reject(thrown);
    })(deps);
    await expect(run(ctx, { displayName: 'Annabelle' })).rejects.toBe(thrown);
    expect(logger.lines).toEqual([
      {
        level: 'error',
        event: 'usecase.failed',
        fields: {
          useCase: 'players.create',
          durationMs: 0,
          errorCode: 'STORAGE_CORRUPTED',
          kind: 'player',
        },
      },
    ]);
  });

  it('logs a StorageError thrown by commit as failed and rethrows it', async () => {
    const { deps, store, logger } = setup();
    const thrown = new StorageError('STORAGE_UNAVAILABLE', {});
    vi.spyOn(store, 'commit').mockRejectedValue(thrown);
    const run = defineCommand('players.create', schema, () =>
      Promise.resolve(ok({ changes: addPlayer, value: 1, events: [] })),
    )(deps);
    await expect(run(ctx, { displayName: 'Annabelle' })).rejects.toBe(thrown);
    expect(logger.lines.map((l) => l.event)).toEqual(['usecase.failed']);
  });
});

describe('Decision.log', () => {
  const line = { event: 'match.finished', fields: { matchId: 'm' } } as const;
  const logged = (logger: RecordingLogger) => logger.lines.filter((l) => l.level === 'info');

  it('writes the business lines at info after a successful commit, before the use-case line', async () => {
    const { deps, logger } = setup();
    const run = defineCommand('players.create', schema, () =>
      Promise.resolve(ok({ changes: addPlayer, value: 1, events: [], log: [line] })),
    )(deps);
    await run(ctx, { displayName: 'Annabelle' });
    expect(logger.lines.map((l) => [l.level, l.event])).toEqual([
      ['info', 'match.finished'],
      ['debug', 'usecase.completed'],
    ]);
    expect(logger.lines[0]?.fields).toEqual({ matchId: 'm' });
  });

  it('writes a line at warn when the decision asks for it', async () => {
    const { deps, logger } = setup();
    const warning = {
      event: 'tournament.correction.ignored_started',
      fields: { count: 1 },
      level: 'warn',
    } as const;
    const run = defineCommand('a.b', schema, () =>
      Promise.resolve(ok({ changes: addPlayer, value: 1, events: [], log: [warning, line] })),
    )(deps);
    await run(ctx, { displayName: 'Annabelle' });
    expect(logger.lines.map((l) => [l.level, l.event, l.fields])).toEqual([
      ['warn', 'tournament.correction.ignored_started', { count: 1 }],
      ['info', 'match.finished', { matchId: 'm' }],
      ['debug', 'usecase.completed', expect.anything()],
    ]);
  });

  it('writes none on a validation failure, a decide error, a conflict or a throw', async () => {
    const { deps, store, logger } = setup();
    const withLog = { changes: addPlayer, value: 1, events: [], log: [line] };
    await defineCommand('a.b', schema, () => Promise.resolve(ok(withLog)))(deps)(ctx, {});
    await defineCommand('a.b', schema, () =>
      Promise.resolve(err(appError('SAME_PLAYER', { playerId: 'p' }))),
    )(deps)(ctx, { displayName: 'Annabelle' });
    await store.commit(addPlayer);
    await defineCommand('a.b', schema, () => Promise.resolve(ok(withLog)))(deps)(ctx, {
      displayName: 'Annabelle',
    });
    const thrown = new Error('x');
    await expect(
      defineCommand('a.b', schema, () => Promise.reject(thrown))(deps)(ctx, {
        displayName: 'Annabelle',
      }),
    ).rejects.toBe(thrown);
    expect(logged(logger)).toEqual([]);
  });

  it('does not change the result when the logger throws', async () => {
    const { deps, store } = setup();
    const boom = (): never => {
      throw new Error('logger down');
    };
    const run = defineCommand('a.b', schema, () =>
      Promise.resolve(ok({ changes: addPlayer, value: 1, events: [event], log: [line] })),
    )({ ...deps, logger: { debug: boom, info: boom, warn: boom, error: boom } });
    expect(await run(ctx, { displayName: 'Annabelle' })).toEqual(ok({ value: 1, events: [event] }));
    expect(await store.read((tx) => tx.get('player', player.id))).toBeDefined();
  });
});

describe('defineQuery', () => {
  it('parses, runs, never commits and logs one completed line', async () => {
    const { deps, store, logger, clock } = setup();
    const commit = vi.spyOn(store, 'commit');
    const run = defineQuery('players.get', schema, (_d, _c, input) => {
      clock.advance(2);
      return Promise.resolve(ok(input.displayName.length));
    })(deps);
    expect(await run(ctx, { displayName: 'Annabelle' })).toEqual(ok(9));
    expect(commit).not.toHaveBeenCalled();
    expect(logger.lines).toEqual([
      {
        level: 'debug',
        event: 'usecase.completed',
        fields: { useCase: 'players.get', durationMs: 2 },
      },
    ]);
  });

  it('rejects an invalid input without running', async () => {
    const { deps, logger } = setup();
    const runFn = vi.fn();
    const result = await defineQuery('players.get', schema, runFn)(deps)(ctx, {});
    expect(runFn).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    expect(logger.lines.map((l) => l.event)).toEqual(['usecase.rejected']);
  });

  it('returns an error value as rejected', async () => {
    const { deps, logger } = setup();
    const error = appError('MATCH_NOT_FOUND', { matchId: 'm' });
    const result = await defineQuery('matches.get', schema, () => Promise.resolve(err(error)))(
      deps,
    )(ctx, {
      displayName: 'Annabelle',
    });
    expect(result).toEqual(err(error));
    expect(logger.lines[0]?.fields).toMatchObject({ errorCode: 'MATCH_NOT_FOUND', matchId: 'm' });
  });

  it('logs a thrown error as INTERNAL_ERROR and rethrows it', async () => {
    const { deps, logger } = setup();
    const thrown = new Error('bug');
    const run = defineQuery('players.get', schema, () => {
      return Promise.reject(thrown);
    })(deps);
    await expect(run(ctx, { displayName: 'Annabelle' })).rejects.toBe(thrown);
    expect(logger.lines[0]?.fields['errorCode']).toBe('INTERNAL_ERROR');
  });
});
