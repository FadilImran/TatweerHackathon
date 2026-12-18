FROM node:22-bookworm-slim AS base
WORKDIR /riwaq
RUN npm install -g pnpm@10.32.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/worker ./apps/worker
COPY apps/bridge ./apps/bridge
RUN pnpm install --frozen-lockfile
ENV NODE_ENV=production
USER node

FROM base AS api
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["pnpm","--filter","@riwaq/api","start"]

FROM base AS worker
CMD ["pnpm","worker"]

FROM base AS bridge
CMD ["pnpm","bridge"]

# Builds the web app for the site image below.
FROM node:22-bookworm-slim AS web
WORKDIR /riwaq
RUN npm install -g pnpm@10.32.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm install --frozen-lockfile --filter @riwaq/web...
RUN pnpm --filter @riwaq/web build

# The hosted full system (Railway or Render): the API also serves the built web app and runs
# background jobs in-process. Kept last so that it is the default build target.
FROM base AS site
COPY --from=web /riwaq/apps/web/dist ./apps/web/dist
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["pnpm","--filter","@riwaq/api","start"]
