FROM node:22.14.0-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY patches/ patches/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/simulation/package.json packages/simulation/
RUN pnpm --filter warehouse-twin --filter @warehouse-twin/web... install --frozen-lockfile --ignore-scripts
COPY apps/web/index.html apps/web/tsconfig.json apps/web/vite.config.ts apps/web/
COPY apps/web/src apps/web/src
COPY apps/web/public apps/web/public
COPY packages/contracts/tsconfig.json packages/contracts/
COPY packages/contracts/src packages/contracts/src
COPY packages/simulation/tsconfig.json packages/simulation/
COPY packages/simulation/src packages/simulation/src
ENV VITE_WAREHOUSE_DEMO=1
RUN pnpm --filter @warehouse-twin/contracts --filter @warehouse-twin/simulation build \
    && pnpm --filter @warehouse-twin/web build

FROM nginx:1.28-alpine
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY infra/demo-nginx.conf /etc/nginx/conf.d/default.conf
