FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml ./
COPY packages/typescript-config/package.json packages/typescript-config/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/validation/package.json packages/validation/
COPY apps/api/package.json apps/api/

RUN pnpm install --filter @roomorah/api... --no-frozen-lockfile

COPY packages/typescript-config packages/typescript-config
COPY packages/shared-types packages/shared-types
COPY packages/validation packages/validation
COPY apps/api apps/api
COPY supabase supabase
COPY infrastructure/scripts/db-migrate.mjs infrastructure/scripts/db-migrate.mjs

RUN pnpm --filter @roomorah/shared-types build \
  && pnpm --filter @roomorah/validation build \
  && pnpm --filter @roomorah/api db:generate \
  && pnpm --filter @roomorah/api build

EXPOSE 4000
CMD ["sh", "-c", "node infrastructure/scripts/db-migrate.mjs apply && node apps/api/dist/server.js"]
