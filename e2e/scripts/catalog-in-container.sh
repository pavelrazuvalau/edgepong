#!/usr/bin/env bash
# Runs the catalog suite (e2e/catalog) in the pinned Playwright container, the only place snapshots are generated
# and compared (fonts and rendering must match CI). Builds the catalog on the host first.
# Usage: e2e/scripts/catalog-in-container.sh [playwright test args, e.g. --update-snapshots]
set -euo pipefail

image="mcr.microsoft.com/playwright:v1.65.2-noble"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

pnpm --filter @edgepong/web catalog:build

# Files the container writes (snapshots, reports) must stay owned by the host user. Rootless Docker maps the
# container's root to the host user, so run as root there; rootful Docker needs the host uid/gid.
user_args=()
if ! docker info --format '{{.SecurityOptions}}' | grep -q rootless; then
  user_args=(--user "$(id -u):$(id -g)" -e HOME=/tmp)
fi

docker run --rm --init --ipc=host "${user_args[@]}" \
  -e CATALOG_IN_CONTAINER=1 \
  -v "$root":/work -w /work/e2e \
  "$image" npx playwright test -c playwright.catalog.config.ts "$@"
