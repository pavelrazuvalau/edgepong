import { describe, expect, it } from 'vitest';
import { PingMessage, PongMessage } from './ping.js';

describe('ping/pong', () => {
  it('parse their own type', () => {
    expect(PingMessage.safeParse({ v: 1, type: 'ping' }).success).toBe(true);
    expect(PongMessage.safeParse({ v: 1, type: 'pong' }).success).toBe(true);
  });
  it('reject the other type and a bad version', () => {
    expect(PingMessage.safeParse({ v: 1, type: 'pong' }).success).toBe(false);
    expect(PongMessage.safeParse({ v: 1, type: 'ping' }).success).toBe(false);
    expect(PingMessage.safeParse({ v: 2, type: 'ping' }).success).toBe(false);
  });
});
