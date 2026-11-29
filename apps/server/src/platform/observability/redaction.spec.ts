import { Writable } from 'node:stream';
import pino, { type LoggerOptions } from 'pino';
import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../test/helpers/test-app.js';
import { buildLoggerOptions } from './logger-options.js';
import { REDACT_PATHS, SECRET_KEYS } from './redaction.js';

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
    for (const field of SECRET_FIELDS) expect(SECRET_KEYS).toContain(field);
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

  describe('at any depth (cap 10)', () => {
    function nest(depth: number, leaf: unknown): unknown {
      return depth === 0 ? leaf : { level: nest(depth - 1, leaf) };
    }

    it.each([5, 8, 9])('redacts a secret %i levels deep', (depth) => {
      const { logger, output } = capture();
      logger.info({ deep: nest(depth, { token: secret('token'), kept: 'visible' }) }, 'deep');
      expect(output()).not.toContain('SECRET-');
      expect(output()).toContain('visible');
    });

    it('truncates instead of logging anything below the cap', () => {
      const { logger, output } = capture();
      logger.info({ deep: nest(14, { token: secret('token'), other: 'beyond-cap' }) }, 'too deep');
      expect(output()).not.toContain('SECRET-');
      expect(output()).not.toContain('beyond-cap');
      expect(output()).toContain('[Truncated]');
    });

    it('redacts in arrays of arrays', () => {
      const { logger, output } = capture();
      logger.info(
        { rows: [[{ a: [{ session: secret('session') }] }], [[[{ nonce: secret('nonce') }]]]] },
        'arrays',
      );
      expect(output()).not.toContain('SECRET-');
    });

    it('redacts in an object cause chain three deep', () => {
      const { logger, output } = capture();
      const cause = {
        message: 'c3',
        cause: { message: 'c2', cause: { message: 'c1', token: secret('token') } },
      };
      logger.error({ err: { message: 'top', cause } }, 'chain');
      expect(output()).not.toContain('SECRET-');
      expect(output()).toContain('c1');
    });

    it('redacts in a real Error cause chain and keeps message, stack and code', () => {
      const { logger, output } = capture();
      const inner = Object.assign(new Error('inner failure'), { signature: secret('signature') });
      const outer = Object.assign(new Error('outer failure', { cause: inner }), {
        code: 'LEASE_REVOKED',
      });
      logger.error({ err: outer }, 'real errors');
      const line = JSON.parse(output()) as {
        err: { message: string; stack: string; code: string };
      };
      expect(output()).not.toContain('SECRET-');
      expect(line.err).toMatchObject({ code: 'LEASE_REVOKED' });
      expect(line.err.message).toContain('outer failure');
      expect(line.err.stack).toContain('Error: outer failure');
      expect(output()).toContain('inner failure');
    });

    it('redacts authorization and cookie keys wherever they appear, case-insensitively', () => {
      const { logger, output } = capture();
      logger.info(
        { a: { b: { c: { d: { Authorization: secret('auth'), COOKIE: secret('cookie') } } } } },
        'h',
      );
      expect(output()).not.toContain('SECRET-');
    });

    it('redacts code in plain objects under err/cause, keeps it only on real Error instances', () => {
      const { logger, output } = capture();
      logger.error({ err: { meta: { code: secret('meta-code') } } }, 'plain err');
      logger.error({ err: { message: 'x', cause: { code: secret('cause-code') } } }, 'plain cause');
      logger.error({ err: { code: secret('err-code') } }, 'plain err code');
      expect(output()).not.toContain('SECRET-');
    });

    it('keeps code on AppError-like and Node errno errors, including a cause chain', () => {
      const { logger, output } = capture();
      class AppError extends Error {
        constructor(readonly code: string) {
          super('app');
        }
      }
      const errno = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      logger.error({ err: new AppError('SEQ_GAP') }, 'app');
      logger.error({ err: new Error('wrap', { cause: errno }) }, 'errno');
      expect(output()).toContain('SEQ_GAP');
      expect(output()).toContain('ENOENT');
    });

    it('still redacts a top-level code field', () => {
      const { logger, output } = capture();
      logger.info({ code: secret('code') }, 'invite');
      expect(output()).not.toContain('SECRET-');
    });
  });

  describe('url and path fields', () => {
    it.each([
      ['/x?token=SECRET-q', '/x'],
      ['/x#frag-SECRET', '/x'],
      ['/x?a=1#b', '/x'],
      ['/plain', '/plain'],
    ])('logs %s as %s, at any depth', (raw, expected) => {
      const { logger, output } = capture();
      logger.info({ url: raw, http: { path: raw }, a: { b: { c: [{ url: raw }] } } }, 'u');
      const line = JSON.parse(output()) as {
        url: string;
        http: { path: string };
        a: { b: { c: { url: string }[] } };
      };
      expect(output()).not.toContain('SECRET-');
      expect(line.url).toBe(expected);
      expect(line.http.path).toBe(expected);
      expect(line.a.b.c[0]?.url).toBe(expected);
    });
  });

  describe('free text (documented limit)', () => {
    it('does NOT scrub a secret interpolated into err.message or msg', () => {
      // Only keys are redacted, never values inside text. This is why docs/07 §4 and docs/06 §3 forbid
      // interpolating secrets into messages: if this assertion ever fails, update that rule deliberately.
      const { logger, output } = capture();
      logger.error({ err: new Error('bad token SECRET-free-text') }, 'failed with SECRET-in-msg');
      expect(output()).toContain('SECRET-free-text');
      expect(output()).toContain('SECRET-in-msg');
    });
  });
});
