import { toTrustedScriptUrl } from '../shared/security';

export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  // lib.dom's register() is typed for string | URL; the browser accepts TrustedScriptURL at runtime.
  const scriptUrl = toTrustedScriptUrl('/sw.js') as string;
  await navigator.serviceWorker.register(scriptUrl, { scope: '/' });
}
