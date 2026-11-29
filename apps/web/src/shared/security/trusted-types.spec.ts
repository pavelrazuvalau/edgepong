import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakePolicyOptions {
  createScriptURL: (input: string) => string;
}

function installFakeTrustedTypes(): {
  createPolicy: ReturnType<typeof vi.fn>;
  policies: { name: string; options: FakePolicyOptions }[];
} {
  const policies: { name: string; options: FakePolicyOptions }[] = [];
  const createPolicy = vi.fn((name: string, options: FakePolicyOptions) => {
    policies.push({ name, options });
    return { createScriptURL: (input: string) => `trusted:${options.createScriptURL(input)}` };
  });
  Object.defineProperty(window, 'trustedTypes', { value: { createPolicy }, configurable: true });
  return { createPolicy, policies };
}

async function load(): Promise<typeof import('./trusted-types')> {
  vi.resetModules();
  return import('./trusted-types');
}

describe('trusted types policy', () => {
  beforeEach(() => {
    Reflect.deleteProperty(window, 'trustedTypes');
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'trustedTypes');
  });

  it('creates the policy named edgepong and allows /sw.js', async () => {
    const { createPolicy, policies } = installFakeTrustedTypes();
    const mod = await load();
    expect(mod.TRUSTED_TYPES_POLICY_NAME).toBe('edgepong');
    expect(mod.ALLOWED_SCRIPT_URLS).toEqual(['/sw.js']);
    expect(mod.toTrustedScriptUrl('/sw.js')).toBe('trusted:/sw.js');
    expect(createPolicy).toHaveBeenCalledTimes(1);
    expect(policies[0]?.name).toBe('edgepong');
  });

  it.each(['/evil.js', 'https://evil.example/sw.js', '/sw.js?x=1'])(
    'throws for the non-allowlisted url %s',
    async (url) => {
      installFakeTrustedTypes();
      const mod = await load();
      expect(() => mod.toTrustedScriptUrl(url)).toThrow();
    },
  );

  it('creates the policy only once across calls', async () => {
    const { createPolicy } = installFakeTrustedTypes();
    const mod = await load();
    mod.toTrustedScriptUrl('/sw.js');
    mod.toTrustedScriptUrl('/sw.js');
    expect(createPolicy).toHaveBeenCalledTimes(1);
  });

  it('returns the plain string where trusted types are unsupported', async () => {
    const mod = await load();
    expect(mod.toTrustedScriptUrl('/sw.js')).toBe('/sw.js');
  });

  it('still rejects non-allowlisted urls without trusted types support', async () => {
    const mod = await load();
    expect(() => mod.toTrustedScriptUrl('/evil.js')).toThrow();
  });
});
