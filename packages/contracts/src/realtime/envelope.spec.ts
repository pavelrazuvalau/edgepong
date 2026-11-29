import { describe, expect, it } from 'vitest';
import { WsEnvelope } from './envelope.js';

describe('WsEnvelope', () => {
  it('parses minimal and full envelopes', () => {
    expect(WsEnvelope.safeParse({ v: 1, type: 'x' }).success).toBe(true);
    expect(
      WsEnvelope.safeParse({
        v: 1,
        type: 'x',
        id: 'a',
        traceId: 't_0190a5c0-7b3e-7c4d-8a1f-2b3c4d5e6f70',
      }).success,
    ).toBe(true);
  });
  it('passes extra keys through', () => {
    expect(WsEnvelope.parse({ v: 1, type: 'x', payload: { a: 1 } })).toEqual({
      v: 1,
      type: 'x',
      payload: { a: 1 },
    });
  });
  it('rejects v: 2, missing type and bad traceId', () => {
    expect(WsEnvelope.safeParse({ v: 2, type: 'x' }).success).toBe(false);
    expect(WsEnvelope.safeParse({ v: 1 }).success).toBe(false);
    expect(WsEnvelope.safeParse({ v: 1, type: 'x', traceId: 'nope' }).success).toBe(false);
  });
});
