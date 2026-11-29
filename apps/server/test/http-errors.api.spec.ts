import { ErrorResponse } from '@edgepong/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { LOG_EVENTS } from '../src/platform/observability/log-events.js';
import { linesMissingExplicitEvent } from './helpers/event-guard.js';
import { ProbeModule } from './helpers/probe.controller.js';
import { startTestApp, type TestApp } from './helpers/test-app.js';

const TRACE = 't_0190a0a0-1111-7222-8333-444455556666';

describe('error catalog responses', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });

  async function start() {
    started = await startTestApp({}, { extraModules: [ProbeModule] });
    return started;
  }

  it('answers an invalid body with 400 VALIDATION_FAILED as an ErrorResponse and logs a warn', async () => {
    const { app, logs } = await start();
    const res = await app.inject({
      method: 'POST',
      url: '/api/__probe/echo',
      payload: { name: '' },
    });
    expect(res.statusCode).toBe(400);
    const body = ErrorResponse.parse(res.json());
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(res.json())).not.toContain('"stack"');
    const line = logs().find((l) => l['event'] === LOG_EVENTS.requestRejected);
    expect(line).toMatchObject({ level: 'warn', status: 400, errorCode: 'VALIDATION_FAILED' });
    expect(line).not.toHaveProperty('err');
    expect(line?.['issues']).toEqual([{ path: 'name', issue: 'too_small' }]);
  });

  it('passes a valid body through', async () => {
    const { app } = await start();
    const res = await app.inject({
      method: 'POST',
      url: '/api/__probe/echo',
      payload: { name: 'Ann' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ name: 'Ann' });
  });

  it('answers malformed JSON with a 400 ErrorResponse, not a 500', async () => {
    const { app } = await start();
    const res = await app.inject({
      method: 'POST',
      url: '/api/__probe/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"name":',
    });
    expect(res.statusCode).toBe(400);
    expect(ErrorResponse.parse(res.json()).error.code).toBe('BAD_REQUEST');
  });

  it('answers a 405 with BAD_REQUEST keeping the status', async () => {
    const { app } = await start();
    const res = await app.inject({ method: 'GET', url: '/api/__probe/method' });
    expect(res.statusCode).toBe(405);
    expect(ErrorResponse.parse(res.json()).error.code).toBe('BAD_REQUEST');
  });

  it('turns a 5xx HttpException into an opaque 500 INTERNAL_ERROR logged as failed', async () => {
    const { app, logs } = await start();
    const res = await app.inject({ method: 'GET', url: '/api/__probe/unavailable' });
    expect(res.statusCode).toBe(500);
    expect(ErrorResponse.parse(res.json()).error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Internal error',
    });
    expect(res.body).not.toContain('secret detail');
    const line = logs().find((l) => l['event'] === LOG_EVENTS.requestFailed);
    expect(line).toMatchObject({ level: 'error', status: 500, errorCode: 'INTERNAL_ERROR' });
    expect(JSON.stringify(line)).toContain('secret detail');
  });

  it('answers an AppError with its own status and code, logged at warn', async () => {
    const { app, logs } = await start();
    const res = await app.inject({ method: 'GET', url: '/api/__probe/rejected' });
    expect(res.statusCode).toBe(429);
    expect(ErrorResponse.parse(res.json()).error).toMatchObject({
      code: 'RATE_LIMITED',
      message: 'Slow down',
    });
    expect(logs().find((l) => l['event'] === LOG_EVENTS.requestRejected)).toMatchObject({
      level: 'warn',
      status: 429,
      errorCode: 'RATE_LIMITED',
    });
  });

  it('hides an unexpected error behind 500 INTERNAL_ERROR and logs it with its cause chain', async () => {
    const { app, logs } = await start();
    const res = await app.inject({ method: 'GET', url: '/api/__probe/boom' });
    expect(res.statusCode).toBe(500);
    const body = ErrorResponse.parse(res.json());
    expect(body.error).toEqual({ code: 'INTERNAL_ERROR', message: 'Internal error' });
    expect(res.body).not.toContain('sensitive');
    expect(res.body).not.toContain('root cause');
    expect(res.body).not.toContain('stack');
    const line = logs().find((l) => l['event'] === LOG_EVENTS.requestFailed);
    expect(line).toMatchObject({ level: 'error', status: 500, errorCode: 'INTERNAL_ERROR' });
    const serialized = JSON.stringify(line);
    expect(serialized).toContain('sensitive internal detail');
    expect(serialized).toContain('root cause detail');
  });

  it('answers an unknown /api route with 404 NOT_FOUND JSON', async () => {
    const { app } = await start();
    const res = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(ErrorResponse.parse(res.json()).error.code).toBe('NOT_FOUND');
  });

  it('echoes a valid X-Trace-Id in the error body and omits it otherwise', async () => {
    const { app } = await start();
    const withTrace = await app.inject({
      method: 'GET',
      url: '/api/nope',
      headers: { 'x-trace-id': TRACE },
    });
    expect(ErrorResponse.parse(withTrace.json()).error.traceId).toBe(TRACE);
    const without = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(ErrorResponse.parse(without.json()).error).not.toHaveProperty('traceId');
    const hostile = await app.inject({
      method: 'GET',
      url: '/api/nope',
      headers: { 'x-trace-id': 'not-a-trace' },
    });
    expect(ErrorResponse.parse(hostile.json()).error).not.toHaveProperty('traceId');
  });

  it('writes every filter line with an explicit catalog event', async () => {
    const { app, logs } = await start();
    await app.inject({ method: 'GET', url: '/api/__probe/boom' });
    await app.inject({ method: 'GET', url: '/api/__probe/rejected' });
    await app.inject({ method: 'GET', url: '/api/nope' });
    expect(linesMissingExplicitEvent(logs())).toEqual([]);
    expect(logs().filter((l) => l['event'] === LOG_EVENTS.requestRejected)).toHaveLength(2);
  });
});
