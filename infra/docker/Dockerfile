# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# EdgePong image: build everything with pnpm/turbo, ship only the server's prod deps + built output.
# Layout mirrors the repo (the server resolves its web root and migrations relative to its own dist):
#   /app/apps/server/{dist,drizzle,package.json,node_modules}   /app/apps/web/dist

FROM node:26.13.1-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
# Node 26 no longer bundles corepack; pin the root packageManager version explicitly.
RUN npm install --global pnpm@12.23.0
WORKDIR /repo

# --- deps: install the whole workspace (cached by lockfile + manifests) ---------------------------
FROM base AS deps
# Fallback toolchain in case better-sqlite3 has no prebuild for the platform.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
# Layer 1 depends only on the lockfile: `pnpm fetch` downloads every package into the store without
# needing the workspace manifests, so source edits do not invalidate it.
# The saving relies on the persistent BuildKit cache mount (id=pnpm-store); a builder without a
# persistent cache (fresh CI runner) re-downloads on every build.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

# --- build: compile all packages, then extract the server's production dependencies -------------
FROM deps AS build
ARG APP_VERSION=0.0.0+dev
# The web client reads APP_VERSION at build time (Vite define).
ENV APP_VERSION=$APP_VERSION
RUN pnpm turbo run build
# --legacy: pnpm 10+ refuses `deploy` without inject-workspace-packages; legacy mode copies the
# workspace packages (@edgepong/contracts, @edgepong/domain: package.json + built dist) into node_modules.
RUN pnpm --filter @edgepong/server deploy --legacy --prod /out

# --- runtime ---------------------------------------------------------------------------------------
FROM node:26.13.1-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS runtime
ARG APP_VERSION=0.0.0+dev
ARG APP_COMMIT=unknown
ENV NODE_ENV=production \
    APP_VERSION=$APP_VERSION \
    APP_COMMIT=$APP_COMMIT \
    DATA_DIR=/data \
    PORT=3000

# setpriv (util-linux) is in node:slim; the entrypoint uses it to drop root after fixing /data.
# The base image already has uid/gid 1000 as `node`; rename it.
RUN groupmod --new-name edgepong node \
    && usermod --login edgepong --home /nonexistent --shell /usr/sbin/nologin node \
    && mkdir -p /data && chown 1000:1000 /data

WORKDIR /app
COPY --from=build /out/node_modules ./apps/server/node_modules
COPY --from=build /repo/apps/server/package.json ./apps/server/package.json
COPY --from=build /repo/apps/server/dist ./apps/server/dist
COPY --from=build /repo/apps/server/drizzle ./apps/server/drizzle
COPY --from=build /repo/apps/web/dist ./apps/web/dist
COPY infra/docker/entrypoint.sh /app/entrypoint.sh
RUN chmod 0755 /app/entrypoint.sh

VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["node", "apps/server/dist/main.js"]
