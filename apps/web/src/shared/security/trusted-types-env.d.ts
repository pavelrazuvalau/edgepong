// Minimal Trusted Types typings (not part of lib.dom in our TypeScript version).
interface TrustedScriptURL {
  toString(): string;
}
interface TrustedTypePolicy {
  createScriptURL(input: string): TrustedScriptURL;
}
interface TrustedTypePolicyFactory {
  createPolicy(
    name: string,
    rules: { createScriptURL?: (input: string) => string },
  ): TrustedTypePolicy;
}
interface Window {
  trustedTypes?: TrustedTypePolicyFactory;
}
