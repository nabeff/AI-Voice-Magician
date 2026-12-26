# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f apps/agent/Dockerfile .
# Debian slim, not Alpine: the LiveKit native bindings ship for glibc.

FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0 TURBO_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS build
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm turbo run build --filter=agent...
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm deploy --filter=agent --prod --legacy /prod/agent
RUN rm -rf /prod/agent/src /prod/agent/test /prod/agent/tsconfig*.json /prod/agent/vitest.config.ts

FROM node:22-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /prod/agent ./
USER node
# The worker's health server listens here in production mode.
EXPOSE 8081
CMD ["node", "dist/main.js", "start"]
