import fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { completionLevel, registerCorrelation, SLOW_REQUEST_MS } from './correlation.middleware.js';

describe('completionLevel', () => {
  it('uses a 500 ms threshold', () => {
    expect(SLOW_REQUEST_MS).toBe(500);
  });

  it.each([
    [0, 'debug'],
    [499, 'debug'],
    [500, 'debug'],
    [501, 'warn'],
    [10_000, 'warn'],
  ] as const)('%i ms -> %s', (ms, level) => {
    expect(completionLevel(ms)).toBe(level);
  });
});

describe('request completion line', () => {
  async function run(durationMs: number) {
    const calls: { level: string; fields: Record<string, unknown>; msg: string }[] = [];
    const record = (level: string) => (fields: object, msg: string) =>
      calls.push({ level, fields: fields as Record<string, unknown>, msg });
    const app = fastify();
    registerCorrelation(app, { debug: record('debug'), warn: record('warn') }, () => durationMs);
    app.get('/thing/:id', () => 'ok');
    await app.inject({ method: 'GET', url: '/thing/1?x=1' });
    await app.close();
    return calls;
  }

  it('logs a slow request at warn with event request.slow', async () => {
    const calls = await run(501);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      level: 'warn',
      msg: 'request slow',
      fields: { event: 'request.slow', durationMs: 501, route: '/thing/:id', status: 200 },
    });
  });

  it('logs a request at exactly 500 ms at debug with event request.completed', async () => {
    const calls = await run(500);
    expect(calls[0]).toMatchObject({
      level: 'debug',
      fields: { event: 'request.completed', durationMs: 500 },
    });
  });
});
