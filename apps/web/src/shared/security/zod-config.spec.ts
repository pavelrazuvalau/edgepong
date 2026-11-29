import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import './zod-config';

describe('zod-config', () => {
  it('disables zod JIT so it never probes Function() under Trusted Types', () => {
    expect(z.config().jitless).toBe(true);
  });
});
