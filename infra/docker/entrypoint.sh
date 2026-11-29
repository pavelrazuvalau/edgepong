#!/bin/sh
# Start as root only to fix ownership of the data volume (a bind mount Docker creates is root-owned),
# then drop to the unprivileged app user. If started non-root (--user), just check that DATA_DIR is writable.
set -eu

DATA_DIR="${DATA_DIR:-/data}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  chown -R 1000:1000 "$DATA_DIR"
  exec setpriv --reuid=1000 --regid=1000 --init-groups "$@"
fi

if [ ! -w "$DATA_DIR" ]; then
  echo "edgepong: DATA_DIR ($DATA_DIR) is not writable by uid $(id -u)" >&2
  exit 1
fi
exec "$@"
