import pino from 'pino';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildPinoOptions } from '../../src/platform/observability/logger-options.js';
import { FALLBACK_EVENTS } from '../../src/platform/observability/log-events.js';
import { linesMissingExplicitEvent } from './event-guard.js';
import { parseLogLines } from './log-lines.js';
import { testConfig } from './test-app.js';

function probe(write: (logger: pino.Logger) => void) {
  let out = '';
  const stream = new Writable({
    write(chunk: Buffer | string, _e, cb) {
      out += chunk.toString();
      cb();
    },
  });
  write(pino(buildPinoOptions(testConfig({ logLevel: 'debug' })), stream));
  return parseLogLines(out);
}

describe('event guard', () => {
  it('rejects a direct logger.info without an event (and the logger does not invent one)', () => {
    const lines = probe((logger) => logger.info('no event here'));
    expect(lines[0]).not.toHaveProperty('event');
    expect(linesMissingExplicitEvent(lines)).toHaveLength(1);
  });

  it('rejects a fallback value on a line without context', () => {
    const lines = [{ level: 'warn', event: FALLBACK_EVENTS.appWarning }];
    expect(linesMissingExplicitEvent(lines)).toHaveLength(1);
  });

  it('rejects an unknown event', () => {
    expect(linesMissingExplicitEvent([{ level: 'error', event: 'made.up' }])).toHaveLength(1);
  });

  it('accepts an explicit event, debug lines and framework lines', () => {
    const lines = [
      { level: 'info', event: 'server.started' },
      { level: 'debug' },
      { level: 'info', context: 'NestApplication' },
    ];
    expect(linesMissingExplicitEvent(lines)).toEqual([]);
  });

  it('gives Nest-context lines a fallback event only when a context is present', () => {
    const lines = probe((logger) => {
      logger.warn({ context: 'Something' }, 'framework');
      logger.warn('ours');
    });
    expect(lines[0]).toHaveProperty('event', FALLBACK_EVENTS.appWarning);
    expect(lines[1]).not.toHaveProperty('event');
  });
});
