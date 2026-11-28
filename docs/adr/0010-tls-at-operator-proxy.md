# ADR-0010: TLS is terminated by the operator's reverse proxy

- **Status:** Accepted · 2026-11-28

## Context

Device-key auth, the service worker and WebCrypto need a secure context, so production must be
HTTPS. Self-hosters differ: many already run nginx, Traefik or a tunnel with their own domain and
Let's Encrypt; others have nothing in front of the app. Certificates are the operator's concern —
bundling a mandatory proxy would clash with existing setups and own ports 80/443.

## Decision

- The app speaks **plain HTTP/WS on an internal port** (`3000`) and never handles certificates.
- **`PUBLIC_ORIGIN` is required** and is the only source of the public origin (signed auth messages,
  CORS, links). `Host` / `X-Forwarded-*` are never used to derive it. It must be `https://` unless the
  host is `localhost` / `127.0.0.1`; otherwise the app refuses to start.
- **`TRUST_PROXY`** (list of proxy addresses/CIDRs) decides whose `X-Forwarded-For` is trusted for the
  client IP (rate limits, logs). Default: trust nobody.
- The app sends its own security headers, **including HSTS** when `PUBLIC_ORIGIN` is HTTPS, so
  protection does not depend on the proxy configuration.
- Shipped examples in `infra/`: `compose.yml` (app only) + `nginx.conf.example` (TLS, HTTP → HTTPS,
  WebSocket upgrade); an optional Caddy profile (`compose.caddy.yml` + `Caddyfile`) for automatic
  Let's Encrypt when the operator has no proxy.
- **Development and tests:**
  - on `http://localhost` no certificate is needed (localhost is a secure context);
  - phones/APK on the LAN: a self-signed certificate from a local CA via `mkcert`; its root is
    installed once on the device. A bare self-signed certificate is not used: Chrome does not register
    a service worker on a certificate error and the Capacitor WebView rejects it;
  - e2e: Caddy with `tls internal` in front of the built image, Playwright with `ignoreHTTPSErrors`,
    so CSP/HSTS are asserted over real HTTPS.

## Consequences

- ➕ Drops in behind any existing proxy (e.g. nginx + Let's Encrypt) without changes.
- ➕ Security headers and origin checks do not depend on proxy config; spoofed forwarded headers
  cannot change the origin.
- ➖ "HTTPS in one command" is only available with the Caddy profile; others configure TLS
  themselves (an nginx example is provided).
- ➖ One more required setting (`PUBLIC_ORIGIN`); a wrong value fails fast at startup.

## Alternatives considered

- **Caddy as a mandatory part of the deployment** — easiest for newcomers, conflicts with existing
  proxies and ports.
- **TLS inside the app** (Node `https`, ACME client) — certificate handling in app code, extra
  attack surface, duplicates what proxies do well.
