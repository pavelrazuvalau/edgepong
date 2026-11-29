import { describe, expect, it } from 'vitest';
import { loadConfig } from './load-config.js';

const base = { PUBLIC_ORIGIN: 'https://edgepong.example.com' };

function errors(env: Record<string, string | undefined>): string[] {
  const result = loadConfig(env);
  if (result.ok) throw new Error('expected err');
  return result.error;
}

function config(env: Record<string, string | undefined>) {
  const result = loadConfig(env);
  if (!result.ok) throw new Error(`expected ok: ${result.error.join('; ')}`);
  return result.value;
}

describe('loadConfig', () => {
  describe('PUBLIC_ORIGIN', () => {
    it('is required', () => {
      expect(errors({})).toContain('PUBLIC_ORIGIN is required');
      expect(errors({ PUBLIC_ORIGIN: '  ' })).toContain('PUBLIC_ORIGIN is required');
    });

    it('rejects plain http on a public host', () => {
      expect(errors({ PUBLIC_ORIGIN: 'http://edgepong.example.com' })).toContain(
        'PUBLIC_ORIGIN must use https unless the host is localhost',
      );
    });

    it.each(['http://localhost:5173', 'http://127.0.0.1:3000'])('accepts %s as http', (origin) => {
      const c = config({ PUBLIC_ORIGIN: origin });
      expect(c.publicOrigin).toBe(origin);
      expect(c.isHttps).toBe(false);
    });

    it('normalizes host case and the default port', () => {
      const c = config({ PUBLIC_ORIGIN: 'https://EdgePong.Example.com:443/' });
      expect(c.publicOrigin).toBe('https://edgepong.example.com');
      expect(c.isHttps).toBe(true);
    });

    it('keeps a non-default port', () => {
      expect(config({ PUBLIC_ORIGIN: 'https://edgepong.example.com:8443' }).publicOrigin).toBe(
        'https://edgepong.example.com:8443',
      );
    });

    it.each([
      'https://edgepong.example.com/app',
      'https://edgepong.example.com/?a=1',
      'https://edgepong.example.com/#x',
      'https://edgepong.example.com?',
      'https://user:pw@edgepong.example.com',
      'ftp://x',
      'not a url',
    ])('rejects %s', (origin) => {
      expect(errors({ PUBLIC_ORIGIN: origin }).length).toBe(1);
    });
  });

  describe('TRUST_PROXY', () => {
    it('defaults to empty', () => {
      expect(config(base).trustProxy).toEqual([]);
    });

    it('parses a trimmed comma list of IPs and CIDRs', () => {
      expect(config({ ...base, TRUST_PROXY: ' 10.0.0.0/8, 172.16.0.1 ' }).trustProxy).toEqual([
        '10.0.0.0/8',
        '172.16.0.1',
      ]);
    });

    it.each(['::1', 'fd00::/8', '10.0.0.0/32'])('accepts the boundary entry %s', (value) => {
      expect(config({ ...base, TRUST_PROXY: value }).trustProxy).toEqual([value]);
    });

    it.each(['nope', '10.0.0.0/99', '10.0.0.0/x', '1.2.3.4,nope', '::/129', '10.0.0.0/33'])(
      'rejects %s',
      (value) => {
        expect(errors({ ...base, TRUST_PROXY: value }).join()).toContain('TRUST_PROXY');
      },
    );
  });

  it('applies defaults', () => {
    expect(config(base)).toEqual({
      publicOrigin: 'https://edgepong.example.com',
      isHttps: true,
      trustProxy: [],
      dataDir: '/data',
      port: 3000,
      logLevel: 'info',
      appVersion: '0.0.0+dev',
      appCommit: 'unknown',
    });
  });

  it('reads explicit values', () => {
    const c = config({
      ...base,
      DATA_DIR: '/var/ep',
      PORT: '8080',
      LOG_LEVEL: 'debug',
      APP_VERSION: '1.2.3',
      APP_COMMIT: 'abc1234',
    });
    expect(c).toMatchObject({
      dataDir: '/var/ep',
      port: 8080,
      logLevel: 'debug',
      appVersion: '1.2.3',
      appCommit: 'abc1234',
    });
  });

  it.each(['abc', '0', '65536', '3.5', '-1'])('rejects PORT=%s', (port) => {
    expect(errors({ ...base, PORT: port }).join()).toContain('PORT');
  });

  it('rejects an unknown LOG_LEVEL', () => {
    expect(errors({ ...base, LOG_LEVEL: 'loud' }).join()).toContain('LOG_LEVEL');
  });

  it('returns every problem at once', () => {
    const problems = errors({ TRUST_PROXY: 'nope', PORT: 'x', LOG_LEVEL: 'loud' });
    expect(problems).toHaveLength(4);
    expect(problems[0]).toBe('PUBLIC_ORIGIN is required');
  });
});
