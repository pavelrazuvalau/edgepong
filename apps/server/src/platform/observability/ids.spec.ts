import { ConnectionId, RequestId } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { newConnectionId, newRequestId } from './ids.js';

describe('correlation ids', () => {
  it('generates valid, distinct request ids', () => {
    const a = newRequestId();
    expect(RequestId.safeParse(a).success).toBe(true);
    expect(a).not.toBe(newRequestId());
  });

  it('generates valid connection ids', () => {
    expect(ConnectionId.safeParse(newConnectionId()).success).toBe(true);
  });

  it('uses UUID version 7', () => {
    expect(newRequestId()[2 + 14]).toBe('7');
  });
});
