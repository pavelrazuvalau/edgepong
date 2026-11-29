import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './register-sw';

describe('registerServiceWorker', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('registers /sw.js with scope /', async () => {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    await registerServiceWorker();
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('is a no-op without service worker support', async () => {
    await expect(registerServiceWorker()).resolves.toBeUndefined();
  });

  it('passes the policy-created object to register when trusted types exist', async () => {
    const trusted = { toString: () => '/sw.js' };
    const createPolicy = vi.fn(() => ({ createScriptURL: () => trusted }));
    Object.defineProperty(window, 'trustedTypes', { value: { createPolicy }, configurable: true });
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    vi.resetModules();
    const { registerServiceWorker: fresh } = await import('./register-sw');
    await fresh();
    expect(register).toHaveBeenCalledWith(trusted, { scope: '/' });
    Reflect.deleteProperty(window, 'trustedTypes');
  });
});
