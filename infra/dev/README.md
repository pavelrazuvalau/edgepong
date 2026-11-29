# Development TLS and e2e (ADR-0010)

On `http://localhost` no certificate is needed: `localhost` is a secure context, so device-key auth,
WebCrypto and the service worker work. HTTPS is only needed for phones, the APK or a LAN hostname.

## LAN HTTPS with mkcert

A bare self-signed certificate does not work: Chrome does not register a service worker on a
certificate error and the Capacitor WebView rejects it. Use a local CA instead.

1. Install [mkcert](https://github.com/FiloSottile/mkcert).
2. Run `infra/dev/mkcert.sh <LAN_IP> <HOSTNAME>` (defaults: `192.168.1.50`, `edgepong.local`). It installs
   the local CA on this machine, issues `infra/dev/certs/dev.pem` for the IP, hostname and `localhost`,
   and writes a Caddyfile that serves it.
3. Start the app on port 3000 with `PUBLIC_ORIGIN=https://edgepong.local` (or the LAN IP), then run the Caddy
   command printed by the script.
4. Install the CA root (`$(mkcert -CAROOT)/rootCA.pem`) once on every device:
   - **Android:** copy `rootCA.pem` to the phone, then Settings > Security > Encryption & credentials >
     Install a certificate > CA certificate. Android 11+ shows it under "User credentials". Chrome and the
     Capacitor WebView trust user CAs only if the app allows them (debug builds do).
   - **iOS:** AirDrop the file, install the profile, then Settings > General > About > Certificate Trust
     Settings and enable it.

Rootless Docker cannot bind port 443 by default: either run `sudo sysctl net.ipv4.ip_unprivileged_port_start=443`
(persist it in `/etc/sysctl.d/`) or publish a high port (`-p 8443:443`) and use `https://<host>:8443` as the origin.

`infra/dev/certs/` holds a private key: it is generated locally and must not be committed.

## e2e

`compose.e2e.yml` runs the built image (`EDGEPONG_IMAGE`, default `edgepong:ci`) behind Caddy with
`tls internal` on `https://localhost:8443`. Playwright uses `ignoreHTTPSErrors`.

```sh
docker build -f infra/docker/Dockerfile --build-arg APP_VERSION=0.0.0+local -t edgepong:ci .
docker compose -f infra/dev/compose.e2e.yml up -d --wait
export E2E_BROWSER_HOME=$(e2e/scripts/trust-caddy-ca.sh)   # needs certutil (libnss3-tools)
pnpm --filter @edgepong/e2e exec playwright install chromium
pnpm --filter @edgepong/e2e e2e
docker compose -f infra/dev/compose.e2e.yml down -v
```

The spec reads the expected version from `/healthz` and fails on `0.0.0+dev`, so always pass `APP_VERSION`. On rootless Docker `infra/dev/.e2e-data`
is owned by a subuid; remove it with a container (`docker run --rm -v "$PWD/infra/dev:/d" alpine rm -rf /d/.e2e-data`).

`./.e2e-data` (next to the compose file) is deliberately not created in advance, so the entrypoint's
chown path runs on a fresh checkout.
