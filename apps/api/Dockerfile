# syntax=docker/dockerfile:1
#
# Production image for the API. Build from the REPOSITORY ROOT (it needs packages/shared):
#   docker build -f apps/api/Dockerfile -t habit-tracker-api .
#   docker run -p 3000:3000 -e DATABASE_URL=... -e CORS_ORIGINS=https://app.example.com habit-tracker-api
#
# On start it applies pending database migrations, then starts the server.

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

# ---- build: install all deps, compile shared + api, then prune to production deps ----
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@habit/api..."
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter "@habit/api..." build \
 && pnpm --filter @habit/api deploy --prod --legacy /out

# ---- runtime: only what the server needs ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" > /dev/null || exit 1
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
