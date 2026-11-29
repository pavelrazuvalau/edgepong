export const TRUSTED_TYPES_POLICY_NAME = 'edgepong';
export const ALLOWED_SCRIPT_URLS: readonly string[] = ['/sw.js'];

let policy: TrustedTypePolicy | undefined;

function assertAllowed(url: string): void {
  if (!ALLOWED_SCRIPT_URLS.includes(url)) {
    throw new Error(`Script URL is not allowlisted: ${url}`);
  }
}

function getPolicy(): TrustedTypePolicy | undefined {
  if (policy) return policy;
  if (typeof window === 'undefined' || !window.trustedTypes) return undefined;
  policy = window.trustedTypes.createPolicy(TRUSTED_TYPES_POLICY_NAME, {
    createScriptURL: (input: string) => {
      assertAllowed(input);
      return input;
    },
  });
  return policy;
}

/** The only place a script URL becomes a TrustedScriptURL (CSP: `trusted-types edgepong`). */
export function toTrustedScriptUrl(url: string): TrustedScriptURL | string {
  assertAllowed(url);
  const active = getPolicy();
  return active ? active.createScriptURL(url) : url;
}
