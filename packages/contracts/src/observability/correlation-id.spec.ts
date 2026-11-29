/// <reference types="node" />
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CORRELATION_ID_MAX_LENGTH, ConnectionId, RequestId, TraceId } from './correlation-id.js';

const V7 = '0190a5c0-7b3e-7c4d-8a1f-2b3c4d5e6f70';

describe('correlation ids', () => {
  it('has max length 38', () => {
    expect(CORRELATION_ID_MAX_LENGTH).toBe(38);
  });

  it.each([
    ['TraceId', TraceId, 't_'],
    ['RequestId', RequestId, 'r_'],
    ['ConnectionId', ConnectionId, 'c_'],
  ] as const)('%s accepts its prefix + random UUID and a UUIDv7', (_n, schema, p) => {
    expect(schema.safeParse(`${p}${randomUUID()}`).success).toBe(true);
    expect(schema.safeParse(`${p}${V7}`).success).toBe(true);
  });

  it.each([
    ['non-UUID body', 't_not-a-uuid'],
    ['prefix only', 't_'],
    ['uppercase UUID', `t_${V7.toUpperCase()}`],
    ['wrong prefix', `r_${V7}`],
    ['no prefix', V7],
    ['10 000 chars', `t_${'a'.repeat(10_000)}`],
    ['trailing newline', `t_${V7}\n`],
    ['embedded newline', `t_${V7}\nx`],
    ['leading text', `x t_${V7}`],
  ])('TraceId rejects %s', (_n, value) => {
    expect(TraceId.safeParse(value).success).toBe(false);
  });

  it('RequestId and ConnectionId reject the trace prefix', () => {
    expect(RequestId.safeParse(`t_${V7}`).success).toBe(false);
    expect(ConnectionId.safeParse(`t_${V7}`).success).toBe(false);
  });
});
