import { afterEach, describe, expect, it } from 'vitest';
import { ProbeModule } from './helpers/probe.controller.js';
import { startTestApp, type TestApp } from './helpers/test-app.js';

describe('explicit proxy trust', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });

  async function ipSeenBy(trustProxy: string[], remoteAddress: string) {
    started = await startTestApp({ trustProxy }, { extraModules: [ProbeModule] });
    const res = await started.app.inject({
      method: 'GET',
      url: '/api/__probe/ip',
      remoteAddress,
      headers: { 'x-forwarded-for': '203.0.113.7' },
    });
    return res.json<{ ip: string }>().ip;
  }

  it('ignores X-Forwarded-For when no proxy is trusted', async () => {
    expect(await ipSeenBy([], '10.0.0.5')).toBe('10.0.0.5');
  });

  it('honours X-Forwarded-For from a trusted proxy range', async () => {
    expect(await ipSeenBy(['10.0.0.0/8'], '10.0.0.5')).toBe('203.0.113.7');
  });

  it('ignores X-Forwarded-For from a peer outside the trusted range', async () => {
    expect(await ipSeenBy(['10.0.0.0/8'], '192.0.2.9')).toBe('192.0.2.9');
  });
});
