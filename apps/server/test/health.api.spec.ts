import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HealthResponse, ReadyResponse } from '@edgepong/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap/create-app.js';
import type { ReadinessCheck } from '../src/platform/health/readiness-check.js';
import { LOG_EVENTS } from '../src/platform/observability/log-events.js';
import { linesMissingExplicitEvent } from './helpers/event-guard.js';
import { startTestApp, testConfig, type TestApp } from './helpers/test-app.js';
import { resetPinoRoot } from './helpers/reset-pino-root.js';
import { Writable } from 'node:stream';
import { parseLogLines } from './helpers/log-lines.js';

const check = (name: ReadinessCheck['name'], ok: boolean): ReadinessCheck => ({
  name,
  run: () => Promise.resolve(ok ? { status: 'ok' } : { status: 'fail', detail: 'disk full' }),
});

describe('health endpoints', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });

  it('GET /healthz answers 200 with version and commit', async () => {
    started = await startTestApp({ appVersion: '1.2.3', appCommit: 'abc123' });
    const res = await started.app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({
      status: 'ok',
      version: '1.2.3',
      commit: 'abc123',
    });
  });

  it('serves /healthz and /readyz with a trailing slash too', async () => {
    started = await startTestApp();
    expect((await started.app.inject({ method: 'GET', url: '/healthz/' })).statusCode).toBe(200);
    expect((await started.app.inject({ method: 'GET', url: '/readyz/' })).statusCode).toBe(200);
  });

  it('GET /readyz is 200 ready with all three checks ok on a healthy app', async () => {
    started = await startTestApp();
    const res = await started.app.inject({ method: 'GET', url: '/readyz' });
    expect(res.statusCode).toBe(200);
    expect(ReadyResponse.parse(res.json())).toEqual({
      status: 'ready',
      checks: {
        database: { status: 'ok' },
        migrations: { status: 'ok' },
        diskSpace: { status: 'ok' },
      },
    });
  });

  it('GET /readyz is 503 not-ready and names the failing check', async () => {
    started = await startTestApp(
      {},
      {
        readinessChecks: [
          check('database', true),
          check('migrations', true),
          check('diskSpace', false),
        ],
      },
    );
    const res = await started.app.inject({ method: 'GET', url: '/readyz' });
    expect(res.statusCode).toBe(503);
    expect(ReadyResponse.parse(res.json())).toEqual({
      status: 'not-ready',
      checks: {
        database: { status: 'ok' },
        migrations: { status: 'ok' },
        diskSpace: { status: 'fail', detail: 'disk full' },
      },
    });
    const line = started.logs().find((l) => l['event'] === LOG_EVENTS.readinessFailed);
    expect(line).toMatchObject({ level: 'warn', failed: ['diskSpace'] });
    expect(linesMissingExplicitEvent(started.logs())).toEqual([]);
  });

  it('reports a throwing check as failed without leaking the error', async () => {
    const boom: ReadinessCheck = {
      name: 'database',
      run: () => Promise.reject(new Error('secret path /x')),
    };
    started = await startTestApp(
      {},
      { readinessChecks: [boom, check('migrations', true), check('diskSpace', true)] },
    );
    const res = await started.app.inject({ method: 'GET', url: '/readyz' });
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toContain('secret');
    expect(ReadyResponse.parse(res.json()).checks.database.status).toBe('fail');
  });

  it('warns once per outage and logs recovery, not one line per probe', async () => {
    let healthy = false;
    const flaky: ReadinessCheck = {
      name: 'diskSpace',
      run: () =>
        Promise.resolve(healthy ? { status: 'ok' } : { status: 'fail', detail: 'disk full' }),
    };
    started = await startTestApp(
      {},
      { readinessChecks: [check('database', true), check('migrations', true), flaky] },
    );
    const readyz = () => started!.app.inject({ method: 'GET', url: '/readyz' });
    const events = (event: string) => started!.logs().filter((l) => l['event'] === event);

    expect((await readyz()).statusCode).toBe(503);
    expect((await readyz()).statusCode).toBe(503);
    expect(events(LOG_EVENTS.readinessFailed)).toHaveLength(1);
    expect(events(LOG_EVENTS.readinessRecovered)).toHaveLength(0);

    healthy = true;
    expect((await readyz()).statusCode).toBe(200);
    expect((await readyz()).statusCode).toBe(200);
    expect(events(LOG_EVENTS.readinessRecovered)).toHaveLength(1);
    expect(events(LOG_EVENTS.readinessRecovered)[0]).toMatchObject({ level: 'info' });

    healthy = false;
    expect((await readyz()).statusCode).toBe(503);
    expect(events(LOG_EVENTS.readinessFailed)).toHaveLength(2);
    expect(linesMissingExplicitEvent(started.logs())).toEqual([]);
  });

  it('a real DiskSpaceCheck failure makes /readyz 503 through the default wiring', async () => {
    started = await startTestApp(
      {},
      { statfs: () => Promise.resolve({ bavail: 10, bsize: 4096 }) },
    );
    const res = await started.app.inject({ method: 'GET', url: '/readyz' });
    expect(res.statusCode).toBe(503);
    const body = ReadyResponse.parse(res.json());
    expect(body.status).toBe('not-ready');
    expect(body.checks.diskSpace.status).toBe('fail');
    expect(body.checks.diskSpace.detail).toContain('MiB free');
    expect(body.checks.database).toEqual({ status: 'ok' });
    expect(body.checks.migrations).toEqual({ status: 'ok' });
  });

  it('logs applied migrations at startup', async () => {
    started = await startTestApp();
    expect(started.logs().find((l) => l['event'] === LOG_EVENTS.migrationApplied)).toMatchObject({
      level: 'info',
      applied: 1,
      expected: 1,
    });
  });
});

describe.skipIf(process.getuid?.() === 0)('startup with an unwritable data dir', () => {
  it('rejects and logs the data directory at error', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'edgepong-ro-'));
    chmodSync(dataDir, 0o500);
    let buffer = '';
    const logStream = new Writable({
      write(chunk: Buffer | string, _e, cb) {
        buffer += chunk.toString();
        cb();
      },
    });
    try {
      await resetPinoRoot();
      await expect(createApp(testConfig({ dataDir }), { logStream })).rejects.toThrow();
      const line = parseLogLines(buffer).find((l) => l['event'] === LOG_EVENTS.datadirNotWritable);
      expect(line).toMatchObject({ level: 'error', dataDir, msg: 'data directory not writable' });
    } finally {
      chmodSync(dataDir, 0o700);
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
