import { Writable } from 'node:stream';
import pino, { type LoggerOptions } from 'pino';
import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../test/helpers/test-app.js';
import { buildLoggerOptions } from './logger-options.js';
import { REDACT_PATHS } from './redaction.js';

const SECRET_FIELDS = [
  'inviteCode',
  'code',
  'session',
  'token',
  'displayToken',
  'shareToken',
  'nonce',
  'signature',
  'publicKey',
  'privateKey',
  'recoveryKey',
  'recoveryFile',
  'passphrase',
] as const;

function capture() {
  let out = '';
  const stream = new Writable({
    write(chunk: Buffer | string, _enc, cb) {
      out += chunk.toString();
      cb();
    },
  });
  const params = buildLoggerOptions(testConfig({ logLevel: 'debug' }), stream);
  const [options, destination] = params.pinoHttp as [LoggerOptions, NodeJS.WritableStream];
  return { logger: pino(options, destination), output: () => out };
}

const secret = (field: string) => `SECRET-${field}`;

describe('log redaction', () => {
  it('lists every secret field of docs/07 §4', () => {
    for (const field of SECRET_FIELDS) expect(REDACT_PATHS).toContain(`*.${field}`);
    expect(REDACT_PATHS).toContain('req.headers.authorization');
    expect(REDACT_PATHS).toContain('req.headers.cookie');
    expect(REDACT_PATHS).toContain('req.body');
  });

  it.each(SECRET_FIELDS)('redacts %s at depth 0, 1, 2 and 3', (field) => {
    const { logger, output } = capture();
    const value = secret(field);
    logger.info({ [field]: value }, 'depth0');
    logger.info({ a: { [field]: value } }, 'depth1');
    logger.info({ a: { b: { [field]: value } } }, 'depth2');
    logger.info({ a: { b: { c: { [field]: value } } } }, 'depth3');
    expect(output()).not.toContain('SECRET-');
    expect(output().match(/\[Redacted\]/g)).toHaveLength(4);
  });

  it('redacts secrets inside arrays and error causes', () => {
    const { logger, output } = capture();
    logger.info({ items: [{ token: secret('token') }] }, 'array');
    logger.error({ err: { message: 'x', cause: { session: secret('session') } } }, 'cause');
    expect(output()).not.toContain('SECRET-');
  });

  it('redacts authorization and cookie headers and request bodies', () => {
    const { logger, output } = capture();
    logger.info(
      {
        req: {
          headers: { authorization: secret('authorization'), cookie: secret('cookie') },
          body: { anything: secret('body') },
        },
        res: { headers: { 'set-cookie': secret('set-cookie') } },
      },
      'http',
    );
    logger.info({ headers: { authorization: secret('authorization2') } }, 'bare headers');
    expect(output()).not.toContain('SECRET-');
    expect(output()).toContain('[Redacted]');
  });

  it('keeps non-secret fields', () => {
    const { logger, output } = capture();
    logger.info({ matchId: 'm_1', a: { seq: 3 } }, 'kept');
    expect(output()).toContain('"matchId":"m_1"');
    expect(output()).toContain('"seq":3');
  });
});
