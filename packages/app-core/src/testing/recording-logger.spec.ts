import { describe, expect, it } from 'vitest';
import { RecordingLogger, noopLogger } from './recording-logger.js';

describe('RecordingLogger', () => {
  it('records every level in order with its event and fields', () => {
    const logger = new RecordingLogger();
    logger.debug('usecase.completed', { a: 1 });
    logger.info('match.started', { b: 'x' });
    logger.warn('usecase.rejected', { c: true });
    logger.error('usecase.failed', { d: null });
    expect(logger.lines).toEqual([
      { level: 'debug', event: 'usecase.completed', fields: { a: 1 } },
      { level: 'info', event: 'match.started', fields: { b: 'x' } },
      { level: 'warn', event: 'usecase.rejected', fields: { c: true } },
      { level: 'error', event: 'usecase.failed', fields: { d: null } },
    ]);
  });

  it('noopLogger accepts every level and keeps nothing', () => {
    expect(() => {
      noopLogger.debug('usecase.completed', {});
      noopLogger.info('usecase.completed', {});
      noopLogger.warn('usecase.completed', {});
      noopLogger.error('usecase.completed', {});
    }).not.toThrow();
  });
});
