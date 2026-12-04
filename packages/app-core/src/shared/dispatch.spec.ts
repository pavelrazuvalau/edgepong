import { describe, expect, it } from 'vitest';
import { ok } from '@edgepong/domain';
import { appError } from './app-core-error.js';
import { StorageError } from './storage-error.js';
import { dispatch, logFieldsOf } from './dispatch.js';
import { FakeClock } from '../testing/fake-clock.js';
import { RecordingLogger } from '../testing/recording-logger.js';
import { SequentialIds } from '../testing/sequential-ids.js';
import { createInMemoryStore } from '../testing/in-memory-store.js';

const setup = () => {
  const logger = new RecordingLogger();
  const clock = new FakeClock();
  return {
    logger,
    clock,
    deps: { store: createInMemoryStore(), clock, ids: new SequentialIds(), logger },
  };
};

describe('logFieldsOf', () => {
  it('flattens scalar details and drops nothing', () => {
    expect(logFieldsOf(appError('NOT_A_MEMBER', { leagueId: 'l', playerId: 'p' }))).toEqual({
      errorCode: 'NOT_A_MEMBER',
      leagueId: 'l',
      playerId: 'p',
    });
  });

  it('has only the code when the error has no details', () => {
    expect(logFieldsOf(appError('CONFIRMATION_REQUIRED'))).toEqual({
      errorCode: 'CONFIRMATION_REQUIRED',
    });
  });

  it('renders conflicts as kind:id pairs and issues as path:code pairs', () => {
    expect(
      logFieldsOf(
        appError('CONCURRENT_MODIFICATION', {
          conflicts: [
            { kind: 'match', id: 'm1' },
            { kind: 'player', id: 'p1' },
          ],
        }),
      ),
    ).toEqual({ errorCode: 'CONCURRENT_MODIFICATION', conflicts: 'match:m1,player:p1' });
    expect(
      logFieldsOf(
        appError('VALIDATION_FAILED', {
          issues: [
            { path: 'displayName', issue: 'too_small' },
            { path: 'a.b', issue: 'invalid_type' },
          ],
        }),
      ),
    ).toEqual({
      errorCode: 'VALIDATION_FAILED',
      issues: 'displayName:too_small,a.b:invalid_type',
    });
  });
});

describe('dispatch', () => {
  it('logs usecase.completed at debug with the duration and returns the result', async () => {
    const { deps, clock, logger } = setup();
    const result = await dispatch(deps, 'x.y', () => {
      clock.advance(7);
      return Promise.resolve(ok(1));
    });
    expect(result).toEqual(ok(1));
    expect(logger.lines).toEqual([
      { level: 'debug', event: 'usecase.completed', fields: { useCase: 'x.y', durationMs: 7 } },
    ]);
  });

  it('logs usecase.rejected at warn for an error value', async () => {
    const { deps, logger } = setup();
    const error = appError('SAME_PLAYER', { playerId: 'p' });
    const result = await dispatch(deps, 'x.y', () =>
      Promise.resolve({ ok: false as const, error }),
    );
    expect(result).toEqual({ ok: false, error });
    expect(logger.lines).toEqual([
      {
        level: 'warn',
        event: 'usecase.rejected',
        fields: { useCase: 'x.y', durationMs: 0, errorCode: 'SAME_PLAYER', playerId: 'p' },
      },
    ]);
  });

  it('logs a thrown StorageError with its code and rethrows the same object', async () => {
    const { deps, clock, logger } = setup();
    const thrown = new StorageError('STORAGE_UNAVAILABLE', {});
    await expect(
      dispatch(deps, 'x.y', () => {
        clock.advance(3);
        return Promise.reject(thrown);
      }),
    ).rejects.toBe(thrown);
    expect(logger.lines).toEqual([
      {
        level: 'error',
        event: 'usecase.failed',
        fields: { useCase: 'x.y', durationMs: 3, errorCode: 'STORAGE_UNAVAILABLE' },
      },
    ]);
  });

  it('logs any other thrown value as INTERNAL_ERROR and rethrows it unchanged', async () => {
    const { deps, logger } = setup();
    const thrown = new TypeError('boom');
    await expect(
      dispatch(deps, 'x.y', () => {
        return Promise.reject(thrown);
      }),
    ).rejects.toBe(thrown);
    expect(logger.lines).toEqual([
      {
        level: 'error',
        event: 'usecase.failed',
        fields: { useCase: 'x.y', durationMs: 0, errorCode: 'INTERNAL_ERROR' },
      },
    ]);
  });
});
