# RSHUB API — production image (build from the REPO ROOT: docker build -f apps/api/Dockerfile .)
FROM node:26-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@12.29.0
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @rshub/api... --filter @rshub/shared
COPY packages/shared packages/shared
COPY apps/api apps/api
# `prisma generate` only reads the schema, but prisma.config.ts requires DATABASE_URL to be set.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @rshub/shared build \
  && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @rshub/api build
# Copies production deps plus the package.json "files" (dist, Prisma schema + migrations).
RUN pnpm deploy --legacy --filter @rshub/api --prod /out

FROM node:26-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
RUN useradd --system --uid 10001 rshub && mkdir -p /app/storage && chown -R rshub /app/storage
USER rshub
# The app binds $API_PORT, falling back to $PORT (hosts that route by PORT, e.g. Render or Cloud Run).
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://localhost:'+(process.env.API_PORT||process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Migrations are a separate release step run from a repo checkout (this image has no Prisma CLI):
#   DATABASE_URL=... pnpm --filter @rshub/api db:deploy   (see docs/DEPLOYMENT.md)
CMD ["node", "dist/main.js"]
