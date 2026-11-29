#!/usr/bin/env bash
# Trust Caddy's throwaway root CA in an ISOLATED NSS DB so Chromium can register the service worker
# (it refuses SW scripts over certificate errors even with ignoreHTTPSErrors). Never touches the
# user's real ~/.pki/nssdb or any system trust store.
# Usage: E2E_BROWSER_HOME=$(e2e/scripts/trust-caddy-ca.sh) pnpm --filter @edgepong/e2e e2e
# Prints the temp HOME to stdout; Playwright launches Chromium with HOME=$E2E_BROWSER_HOME.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
compose_file="${E2E_COMPOSE_FILE:-$here/../../infra/dev/compose.e2e.yml}"
tmp_home="$(mktemp -d)"
mkdir -p "$tmp_home/.pki/nssdb"

# `exec cat` instead of `cp`: `docker cp` fails on rootless Docker when the container has a read-only bind mount.
docker compose -f "$compose_file" exec -T caddy \
  cat /data/caddy/pki/authorities/local/root.crt > "$tmp_home/root.crt"
certutil -N --empty-password -d "sql:$tmp_home/.pki/nssdb" >&2
certutil -d "sql:$tmp_home/.pki/nssdb" -A -t C,, -n edgepong-e2e -i "$tmp_home/root.crt" >&2

echo "$tmp_home"
