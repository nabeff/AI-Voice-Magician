# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f apps/api/Dockerfile .

FROM node:22-slim AS base
# Prisma needs OpenSSL to pick and load its engines.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0 TURBO_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS build
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm turbo run build --filter=api...
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm deploy --filter=api --prod --legacy /prod/api
WORKDIR /prod/api
# The generated client and the engines for this platform live inside the deployed node_modules.
RUN ./node_modules/.bin/prisma generate && ./node_modules/.bin/prisma version
# Sources, tests and tooling config are not needed at runtime. prisma/ and prisma.config.ts stay for migrations.
RUN rm -rf src test nest-cli.json tsconfig*.json vitest.config*.ts

FROM node:22-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /prod/api ./
USER node
EXPOSE 4000
# Apply pending migrations, then start the server.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
