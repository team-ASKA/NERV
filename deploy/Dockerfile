# syntax=docker/dockerfile:1
# Two images from one file: `app` (site, API, voice, background work) and
# `backup` (nightly copies of the database and tests that they restore).

FROM node:24-bookworm-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
# No install scripts: the only one we need (esbuild) ships its program as a package.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.ts tailwind.config.js postcss.config.js tsconfig*.json ./
COPY public ./public
COPY shared ./shared
COPY src ./src
COPY vendor ./vendor
COPY server ./server
COPY scripts ./scripts
RUN npm run build && npm run check:build

FROM node:24-bookworm-slim AS app
ENV NODE_ENV=production
# Password checks use these threads. Looking up addresses and reading files must not wait behind them.
ENV UV_THREADPOOL_SIZE=8
WORKDIR /app
# Everything is bundled, so there is no node_modules here to keep up to date.
COPY --from=build /src/dist ./dist
COPY --from=build /src/server-dist ./server-dist
# The package managers are of no use at run time, except to an intruder.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
USER node
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=4s --start-period=30s --start-interval=1s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/readyz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "server-dist/index.js"]

FROM postgres:17-bookworm AS backup
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg && rm -rf /var/lib/apt/lists/*
COPY deploy/backup/ /usr/local/bin/
RUN chmod 755 /usr/local/bin/nerv-*
ENTRYPOINT []
CMD ["nerv-backup-loop"]
