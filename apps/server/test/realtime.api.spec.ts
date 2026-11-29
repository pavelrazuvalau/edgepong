import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { LOG_EVENTS } from '../src/platform/observability/log-events.js';
import { PingGateway } from '../src/platform/realtime/ping.gateway.js';
import { isAllowedOrigin } from '../src/platform/realtime/allowed-origins.js';
import { linesMissingExplicitEvent } from './helpers/event-guard.js';
import { startTestApp, testConfig, type TestApp } from './helpers/test-app.js';

const PUBLIC = 'https://edgepong.example.com';

function wsUrl(address: string): string {
  return `ws://127.0.0.1:${new URL(address).port}/ws`;
}

function open(url: string, headers: Record<string, string> = {}): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
    ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
  });
}

function nextMessage(ws: WebSocket): Promise<unknown> {
  return new Promise((resolve) =>
    ws.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')))),
  );
}

function closeCode(ws: WebSocket): Promise<number> {
  return new Promise((resolve) => ws.once('close', (code) => resolve(code)));
}

describe('isAllowedOrigin', () => {
  const config = testConfig({ publicOrigin: PUBLIC });
  it.each([undefined, PUBLIC, 'https://localhost', 'capacitor://localhost'])('allows %s', (o) => {
    expect(isAllowedOrigin(o, config)).toBe(true);
  });
  it.each(['https://evil.example', 'http://localhost', 'null', '', `${PUBLIC}.evil.example`])(
    'denies %s',
    (o) => {
      expect(isAllowedOrigin(o, config)).toBe(false);
    },
  );
});

describe('/ws', () => {
  let started: TestApp | undefined;
  const sockets: WebSocket[] = [];
  afterEach(async () => {
    sockets.splice(0).forEach((s) => s.terminate());
    await started?.close();
    started = undefined;
  });
  const connect = async (headers: Record<string, string> = {}) => {
    const ws = await open(wsUrl((started as TestApp).address), headers);
    sockets.push(ws);
    return ws;
  };

  it('answers ping with pong carrying the same id (no Origin header)', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const ws = await connect();
    const reply = nextMessage(ws);
    ws.send(JSON.stringify({ v: 1, type: 'ping', id: '1' }));
    expect(await reply).toEqual({ v: 1, type: 'pong', id: '1' });
  });

  it('accepts the configured public origin', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const ws = await connect({ Origin: PUBLIC });
    const reply = nextMessage(ws);
    ws.send(JSON.stringify({ v: 1, type: 'ping', id: '2' }));
    expect(await reply).toEqual({ v: 1, type: 'pong', id: '2' });
  });

  it('rejects a foreign origin with 403, also with a spoofed Host', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const url = wsUrl(started.address);
    await expect(open(url, { Origin: 'https://evil.example' })).rejects.toThrow('HTTP 403');
    await expect(
      open(url, { Origin: 'https://evil.example', Host: 'evil.example' }),
    ).rejects.toThrow('HTTP 403');
    await started.whenLogged((l) => l['event'] === LOG_EVENTS.wsUpgradeRejected, 2);
    const rejected = started.logs().filter((l) => l['event'] === LOG_EVENTS.wsUpgradeRejected);
    expect(rejected[0]).toMatchObject({ level: 'warn', origin: 'https://evil.example' });
  });

  it('survives invalid JSON and unknown types, logging them, and keeps answering', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const ws = await connect();
    ws.send('not json');
    ws.send(JSON.stringify({ v: 1, type: 'nope' }));
    const reply = nextMessage(ws);
    ws.send(JSON.stringify({ v: 1, type: 'ping', id: '3' }));
    expect(await reply).toEqual({ v: 1, type: 'pong', id: '3' });
    await started.whenLogged((l) => l['event'] === LOG_EVENTS.wsMessageRejected, 2);
    const lines = started.logs().filter((l) => l['event'] === LOG_EVENTS.wsMessageRejected);
    expect(lines).toHaveLength(2);
    for (const l of lines) {
      expect(l).toMatchObject({ level: 'warn', errorCode: 'VALIDATION_FAILED' });
      expect(String(l['connId'])).toMatch(/^c_/);
    }
    expect(linesMissingExplicitEvent(started.logs())).toEqual([]);
  });

  it('closes with 1009 on a 1 MB frame', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const ws = await connect();
    const closed = closeCode(ws);
    ws.send('x'.repeat(1024 * 1024));
    expect(await closed).toBe(1009);
  });

  it('closes with 1011 when a handler throws, logs it, and keeps serving other connections', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const gateway = started.app.get(PingGateway, { strict: false });
    const internals = gateway as unknown as { onMessage: (...args: unknown[]) => void };
    vi.spyOn(internals, 'onMessage').mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const failing = await connect();
    const closed = closeCode(failing);
    failing.send(JSON.stringify({ v: 1, type: 'ping', id: 'x' }));
    expect(await closed).toBe(1011);
    await started.whenLogged((l) => l['event'] === LOG_EVENTS.wsHandlerFailed);
    const line = started.logs().find((l) => l['event'] === LOG_EVENTS.wsHandlerFailed);
    expect(line).toMatchObject({ level: 'error', errorCode: 'INTERNAL_ERROR' });
    expect(String(line?.['connId'])).toMatch(/^c_/);
    expect(JSON.stringify(line?.['err'])).toContain('boom');
    const other = await connect();
    const reply = nextMessage(other);
    other.send(JSON.stringify({ v: 1, type: 'ping', id: 'y' }));
    expect(await reply).toEqual({ v: 1, type: 'pong', id: 'y' });
  });

  it('only serves the exact path /ws', async () => {
    started = await startTestApp({ publicOrigin: PUBLIC, isHttps: true });
    const url = wsUrl(started.address).replace('/ws', '/other');
    await expect(open(url)).rejects.toThrow();
  });
});
