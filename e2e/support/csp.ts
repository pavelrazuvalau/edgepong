/**
 * The production Content-Security-Policy, a copy of `CONTENT_SECURITY_POLICY` in
 * apps/server/src/platform/http/security-headers.ts. The compose e2e (tests/security-headers.spec.ts) checks
 * the running server sends it; catalog/csp.spec.ts checks it still equals the server source and that the
 * catalog's static server (catalog/serve.mjs) sends it too.
 */
export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types edgepong";
