FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml ./
COPY packages/typescript-config/package.json packages/typescript-config/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/validation/package.json packages/validation/
COPY packages/api-client/package.json packages/api-client/
COPY packages/i18n/package.json packages/i18n/
COPY apps/web/package.json apps/web/

RUN pnpm install --filter @roomorah/web... --no-frozen-lockfile

COPY packages/typescript-config packages/typescript-config
COPY packages/shared-types packages/shared-types
COPY packages/validation packages/validation
COPY packages/api-client packages/api-client
COPY packages/i18n packages/i18n
COPY apps/web apps/web

RUN pnpm --filter "./packages/*" build && pnpm --filter @roomorah/web build

FROM nginx:1.27-alpine AS runtime
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
