import { describe, expect, it } from 'vitest';
import { AUTH_PROTOCOL_VERSION } from './index.js';

describe('AUTH_PROTOCOL_VERSION', () => {
  it('is the v1 protocol tag', () => {
    expect(AUTH_PROTOCOL_VERSION).toBe('edgepong-auth-v1');
  });
});
