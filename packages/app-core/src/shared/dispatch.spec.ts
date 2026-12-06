import { describe, expect, it } from 'vitest';
import { ok } from '@edgepong/domain';
import type { CoreDeps } from './deps.js';
import { appError, type AppCoreError } from './app-core-error.js';
import { StorageError } from './storage-error.js';
import { dispatch, logFieldsOf } from './dispatch.js';
import { FakeClock } from '../testing/fake-clock.js';
import { RecordingLogger } from '../testing/recording-logger.js';
import { SequentialIds } from '../testing/sequential-ids.js';
import { createInMemoryStore } from '../testing/in-memory-store.js';

const throwingDeps = (deps: CoreDeps): CoreDeps => {
  const boom = (): never => {
    throw new Error('logger down');
  };
  return { ...deps, logger: { debug: boom, info: boom, warn: boom, error: boom } };
};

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
  it('maps scalar details to fields next to the code', () => {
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
  it('lets no details key overwrite the base fields', async () => {
    const { deps, clock, logger } = setup();
    const hostile = {
      code: 'SAME_PLAYER',
      details: { playerId: 'p', useCase: 'evil', durationMs: 99, errorCode: 'X' },
    } as unknown as AppCoreError;
    await dispatch(deps, 'x.y', () => {
      clock.advance(4);
      return Promise.resolve({ ok: false as const, error: hostile });
    });
    expect(logger.lines[0]?.fields).toEqual({
      useCase: 'x.y',
      durationMs: 4,
      errorCode: 'SAME_PLAYER',
      playerId: 'p',
    });
  });

  it('keeps the result when the logger throws on the ok path', async () => {
    const { deps } = setup();
    const result = await dispatch(throwingDeps(deps), 'x.y', () => Promise.resolve(ok(1)));
    expect(result).toEqual(ok(1));
  });

  it('keeps the error value when the logger throws on the rejected path', async () => {
    const { deps } = setup();
    const error = appError('SAME_PLAYER', { playerId: 'p' });
    const result = await dispatch(throwingDeps(deps), 'x.y', () =>
      Promise.resolve({ ok: false as const, error }),
    );
    expect(result).toEqual({ ok: false, error });
  });

  it('rethrows the original error when the logger throws on the failed path', async () => {
    const { deps } = setup();
    const thrown = new StorageError('STORAGE_UNAVAILABLE', {});
    await expect(dispatch(throwingDeps(deps), 'x.y', () => Promise.reject(thrown))).rejects.toBe(
      thrown,
    );
  });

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

  it('logs any other thrown error as INTERNAL_ERROR with its name, never its message, and rethrows it', async () => {
    const { deps, logger } = setup();
    const thrown = new TypeError('boom: Ann typed this');
    await expect(
      dispatch(deps, 'x.y', () => {
        return Promise.reject(thrown);
      }),
    ).rejects.toBe(thrown);
    expect(logger.lines).toEqual([
      {
        level: 'error',
        event: 'usecase.failed',
        fields: {
          useCase: 'x.y',
          durationMs: 0,
          errorCode: 'INTERNAL_ERROR',
          errorName: 'TypeError',
        },
      },
    ]);
  });

  it('logs a thrown non-error as INTERNAL_ERROR without a name', async () => {
    const { deps, logger } = setup();
    const thrown = 'Ann typed this';
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test: a non-Error
    await expect(dispatch(deps, 'x.y', () => Promise.reject(thrown))).rejects.toBe(thrown);
    expect(logger.lines.map((l) => l.fields)).toEqual([
      { useCase: 'x.y', durationMs: 0, errorCode: 'INTERNAL_ERROR' },
    ]);
  });

  it('logs the kind, id and reason of a StorageError, and no other detail', async () => {
    const { deps, logger } = setup();
    // Extra keys a mistyped caller could smuggle in: the allowlist keeps them out of the line.
    const details = { kind: 'player', id: 'p1', reason: 'dangling-reference', useCase: 'z', x: 1 };
    const thrown = new StorageError(
      'STORAGE_CORRUPTED',
      details as unknown as ConstructorParameters<typeof StorageError>[1],
    );
    await expect(dispatch(deps, 'x.y', () => Promise.reject(thrown))).rejects.toBe(thrown);
    expect(logger.lines.map((l) => l.fields)).toEqual([
      {
        useCase: 'x.y',
        durationMs: 0,
        errorCode: 'STORAGE_CORRUPTED',
        kind: 'player',
        id: 'p1',
        reason: 'dangling-reference',
      },
    ]);
  });

  it('logs the fixtureId and stageId of a StorageError (a tournament that does not project)', async () => {
    const { deps, logger } = setup();
    const thrown = new StorageError('STORAGE_CORRUPTED', {
      kind: 'tournament',
      id: 't1',
      reason: 'RESULT_INVALID',
      fixtureId: 'ko-r1-m1',
      stageId: 'ko',
    });
    await expect(dispatch(deps, 'x.y', () => Promise.reject(thrown))).rejects.toBe(thrown);
    expect(logger.lines.map((l) => l.fields)).toEqual([
      {
        useCase: 'x.y',
        durationMs: 0,
        errorCode: 'STORAGE_CORRUPTED',
        kind: 'tournament',
        id: 't1',
        reason: 'RESULT_INVALID',
        fixtureId: 'ko-r1-m1',
        stageId: 'ko',
      },
    ]);
  });

  it('logs the version and supported details of a StorageError and the name of its cause', async () => {
    const { deps, logger } = setup();
    const cause = new DOMException('Ann typed this', 'QuotaExceededError');
    const migration = new StorageError(
      'STORAGE_UNAVAILABLE',
      { reason: 'migration-failed', version: 3 },
      { cause },
    );
    const newer = new StorageError('STORAGE_VERSION_UNSUPPORTED', { supported: 2 });
    await expect(dispatch(deps, 'x.y', () => Promise.reject(migration))).rejects.toBe(migration);
    await expect(dispatch(deps, 'x.y', () => Promise.reject(newer))).rejects.toBe(newer);
    expect(logger.lines.map((l) => l.fields)).toEqual([
      {
        useCase: 'x.y',
        durationMs: 0,
        errorCode: 'STORAGE_UNAVAILABLE',
        reason: 'migration-failed',
        version: 3,
        causeName: 'QuotaExceededError',
      },
      { useCase: 'x.y', durationMs: 0, errorCode: 'STORAGE_VERSION_UNSUPPORTED', supported: 2 },
    ]);
  });

  it('logs the name of the cause of any other error, never its message', async () => {
    const { deps, logger } = setup();
    const thrown = new Error('wrapped: Ann typed this', { cause: new RangeError('Ann') });
    const odd = new Error('odd', { cause: 'Ann typed this' });
    await expect(dispatch(deps, 'x.y', () => Promise.reject(thrown))).rejects.toBe(thrown);
    await expect(dispatch(deps, 'x.y', () => Promise.reject(odd))).rejects.toBe(odd);
    expect(logger.lines.map((l) => l.fields)).toEqual([
      {
        useCase: 'x.y',
        durationMs: 0,
        errorCode: 'INTERNAL_ERROR',
        errorName: 'Error',
        causeName: 'RangeError',
      },
      { useCase: 'x.y', durationMs: 0, errorCode: 'INTERNAL_ERROR', errorName: 'Error' },
    ]);
  });
});
