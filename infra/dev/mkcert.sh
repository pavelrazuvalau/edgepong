#!/bin/sh
# Issue a locally trusted certificate (mkcert) for LAN testing of the PWA / APK (ADR-0010).
# Usage: infra/dev/mkcert.sh [LAN_IP] [HOSTNAME]
#   e.g. infra/dev/mkcert.sh 192.168.1.50 edgepong.local
# Requires mkcert (https://github.com/FiloSottile/mkcert) to be installed.
set -eu

LAN_IP="${1:-192.168.1.50}"
HOST_NAME="${2:-edgepong.local}"
OUT="$(cd "$(dirname "$0")" && pwd)/certs"

command -v mkcert >/dev/null 2>&1 || { echo "mkcert is not installed" >&2; exit 1; }

mkdir -p "$OUT"
mkcert -install # creates the local CA and trusts it on this machine
mkcert -cert-file "$OUT/dev.pem" -key-file "$OUT/dev-key.pem" "$LAN_IP" "$HOST_NAME" localhost 127.0.0.1 ::1

cat > "$OUT/Caddyfile" <<CADDY
https://$HOST_NAME, https://$LAN_IP, https://localhost {
	tls /certs/dev.pem /certs/dev-key.pem
	reverse_proxy host.docker.internal:3000
}
CADDY

echo
echo "Certificate: $OUT/dev.pem"
echo "Root CA to install on phones: $(mkcert -CAROOT)/rootCA.pem"
echo "Run the proxy:"
echo "  docker run --rm -p 443:443 --add-host=host.docker.internal:host-gateway -v $OUT:/certs:ro \\"
echo "    -v $OUT/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2"
echo "Start the app with PUBLIC_ORIGIN=https://$HOST_NAME (or https://$LAN_IP)."
