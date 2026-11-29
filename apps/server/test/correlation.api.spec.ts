import { RequestId } from '@edgepong/contracts';
import { Controller, Get, Logger, Module } from '@nestjs/common';
import { afterEach, describe, expect, it } from 'vitest';
import { FALLBACK_EVENTS, LOG_EVENTS } from '../src/platform/observability/log-events.js';
import { linesMissingExplicitEvent } from './helpers/event-guard.js';
import { startTestApp, type TestApp } from './helpers/test-app.js';

@Controller('api/test-log')
class LoggingController {
  private readonly logger = new Logger('LoggingController');

  @Get()
  async log(): Promise<{ ok: true }> {
    this.logger.warn('before await');
    await new Promise((resolve) => setImmediate(resolve));
    this.logger.warn('after await');
    return { ok: true };
  }

  @Get('boom')
  boom(): never {
    throw new Error('kaput');
  }
}

@Module({ controllers: [LoggingController] })
class LoggingModule {}

const isCompletion = (line: Record<string, unknown>) => line['msg'] === 'request completed';
const TRACE = 't_0190a0a0-1111-7222-8333-444455556666';

describe('correlation and logging', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });

  async function request(headers: Record<string, string> = {}) {
    started = await startTestApp({ logLevel: 'debug' });
    const before = started.logs().length;
    const res = await started.app.inject({ method: 'GET', url: '/api/nothing?secret=Q', headers });
    await started.whenLogged(isCompletion); // onResponse fires after inject resolves
    return { res, lines: started.logs().slice(before) };
  }

  it('logs the startup line with version, commit, node and a config summary', async () => {
    started = await startTestApp({ appVersion: '1.2.3', appCommit: 'abc1234' });
    const line = started.logs().find((l) => l['msg'] === 'server started');
    expect(line).toBeDefined();
    expect(line).toMatchObject({
      level: 'info',
      event: 'server.started',
      app: { version: '1.2.3', commit: 'abc1234' },
      node: process.version,
    });
    expect(Object.keys(line?.['config'] as object).sort()).toEqual(
      ['dataDir', 'logLevel', 'port', 'publicOrigin', 'trustProxyCount'].sort(),
    );
    expect(line?.['config']).toMatchObject({
      trustProxyCount: 0,
      publicOrigin: 'http://localhost:3000',
    });
  });

  it('puts app on every line', async () => {
    started = await startTestApp({ appVersion: '9.9.9', logLevel: 'debug' });
    await started.app.inject({ method: 'GET', url: '/api/nothing' });
    await started.whenLogged(isCompletion);
    for (const line of started.logs()) expect(line['app']).toMatchObject({ version: '9.9.9' });
  });

  it('gives every line of one request the same valid reqId', async () => {
    const { lines } = await request();
    expect(lines.length).toBeGreaterThan(0);
    const ids = new Set(lines.map((l) => l['reqId']));
    expect(ids.size).toBe(1);
    expect(RequestId.safeParse([...ids][0]).success).toBe(true);
  });

  it('uses a different reqId per request', async () => {
    started = await startTestApp({ logLevel: 'debug' });
    await started.app.inject({ method: 'GET', url: '/api/a' });
    await started.app.inject({ method: 'GET', url: '/api/b' });
    await started.whenLogged(isCompletion, 2);
    const ids = new Set(
      started
        .logs()
        .map((l) => l['reqId'])
        .filter(Boolean),
    );
    expect(ids.size).toBe(2);
  });

  it('writes a debug completion line with durationMs, status and the route, never the query', async () => {
    const { lines } = await request();
    const done = lines.find((l) => l['msg'] === 'request completed');
    expect(done).toMatchObject({
      level: 'debug',
      event: 'request.completed',
      method: 'GET',
      status: 404,
    });
    expect(typeof done?.['durationMs']).toBe('number');
    expect(JSON.stringify(lines)).not.toContain('secret=Q');
  });

  it('adds a valid X-Trace-Id as traceId on the request lines', async () => {
    const { lines } = await request({ 'x-trace-id': TRACE });
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line['traceId']).toBe(TRACE);
  });

  it('omits traceId when the header is absent', async () => {
    const { lines } = await request();
    for (const line of lines) expect(line).not.toHaveProperty('traceId');
  });

  it.each([
    ['10k chars', 'x'.repeat(10_000)],
    // a space, not \n: header values cannot carry newlines through the transport (the client rejects them)
    ['injected json line', 't_abc {"level":60}'],
    ['request id prefix', 'r_0190a0a0-1111-7222-8333-444455556666'],
    ['uppercase uuid', 't_0190A0A0-1111-7222-8333-444455556666'],
  ])('ignores a hostile X-Trace-Id (%s) and never logs it', async (_name, value) => {
    const { lines } = await request({ 'x-trace-id': value });
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).not.toHaveProperty('traceId');
    expect(JSON.stringify(started?.logs())).not.toContain(value);
  });

  it('does not dump request headers into the log', async () => {
    const { lines } = await request({ authorization: 'Bearer SECRET-A', cookie: 'sid=SECRET-C' });
    expect(JSON.stringify(started?.logs())).not.toMatch(/SECRET-/);
    expect(lines.some((l) => 'headers' in l)).toBe(false);
    for (const req of lines.map((l) => l['req']).filter((r) => r !== undefined)) {
      expect(req).toEqual({ method: 'GET' });
    }
  });

  describe('lines written by application code during a request', () => {
    async function call(url: string, headers: Record<string, string> = {}) {
      started = await startTestApp({ logLevel: 'debug' }, { extraModules: [LoggingModule] });
      const before = started.logs().length;
      const res = await started.app.inject({ method: 'GET', url, headers });
      await started.whenLogged(isCompletion);
      return { res, lines: started.logs().slice(before) };
    }

    it('carries the same reqId and traceId before and after an await, and on the completion line', async () => {
      const { res, lines } = await call('/api/test-log', { 'x-trace-id': TRACE });
      expect(res.statusCode).toBe(200);
      expect(lines.map((l) => l['msg'])).toEqual([
        'before await',
        'after await',
        'request completed',
      ]);
      expect(new Set(lines.map((l) => l['reqId'])).size).toBe(1);
      for (const line of lines) expect(line['traceId']).toBe(TRACE);
    });

    it('never serializes request headers or the url on those lines', async () => {
      const { lines } = await call('/api/test-log?token=SECRET-Q', {
        authorization: 'Bearer SECRET-A',
        cookie: 'sid=SECRET-C',
        'x-trace-id': 'SECRET-T',
      });
      expect(JSON.stringify(lines)).not.toContain('SECRET-');
      const reqFields = lines.map((l) => l['req']).filter((r) => r !== undefined);
      for (const req of reqFields) expect(req).toEqual({ method: 'GET' });
    });

    it('logs an unhandled error with the same reqId as the completion line', async () => {
      const { res, lines } = await call('/api/test-log/boom');
      expect(res.statusCode).toBe(500);
      const failure = lines.find((l) => l['level'] === 'error');
      expect(failure).toBeDefined();
      expect(failure?.['reqId']).toBe(lines.find(isCompletion)?.['reqId']);
    });
  });

  describe('event keys', () => {
    it('puts an explicit catalog event on every info/warn/error line our code wrote in a whole run', async () => {
      started = await startTestApp({ logLevel: 'info' }, { extraModules: [LoggingModule] });
      await started.app.inject({ method: 'GET', url: '/api/test-log' });
      await started.app.inject({ method: 'GET', url: '/api/test-log/boom' });
      await started.whenLogged((l) => l['level'] === 'error');
      const lines = started.logs();
      expect(lines.some((l) => l['event'] === LOG_EVENTS.serverStarted)).toBe(true);
      // the exception filter now owns unhandled errors, so no framework error line is expected here
      expect(lines.some((l) => l['event'] === LOG_EVENTS.requestFailed)).toBe(true);
      expect(linesMissingExplicitEvent(lines)).toEqual([]);
      for (const line of lines.filter(
        (l) => l['context'] === undefined && l['level'] !== 'debug',
      )) {
        expect(Object.values(FALLBACK_EVENTS)).not.toContain(line['event']);
      }
    });

    it('keeps Nest framework lines at debug', async () => {
      started = await startTestApp({ logLevel: 'debug' });
      const framework = started
        .logs()
        .filter((l) =>
          ['InstanceLoader', 'NestFactory', 'NestApplication'].includes(String(l['context'])),
        );
      expect(framework.length).toBeGreaterThan(0);
      for (const line of framework) expect(line['level']).toBe('debug');
    });

    it('has lowercase dotted area.action values', () => {
      for (const value of Object.values(LOG_EVENTS))
        expect(value).toMatch(/^[a-z]+(\.[a-z][a-z_]*)+$/);
    });
  });
});
