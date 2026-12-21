ARG NODE_IMAGE=node:24.15.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d

FROM ${NODE_IMAGE} AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NX_DAEMON=false

RUN corepack enable && corepack prepare pnpm@12.15.0 --activate

FROM base AS deps

WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY libs/core/package.json ./libs/core/
COPY libs/shared/protocol/package.json ./libs/shared/protocol/
COPY apps/web/gateway/package.json ./apps/web/gateway/
COPY apps/web/docs/package.json ./apps/web/docs/
COPY apps/web/realtime/package.json ./apps/web/realtime/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/lantern-harbor/package.json ./apps/web/lantern-harbor/
RUN HUSKY=0 pnpm install --frozen-lockfile

FROM deps AS build

COPY . .
RUN pnpm nx run-many -t build -p web-gateway web-realtime worker

FROM build AS production-deps

RUN pnpm --filter @pixora/web-gateway deploy --prod --legacy --offline --ignore-scripts /runtime/gateway && \
    pnpm --filter @pixora/web-realtime deploy --prod --legacy --offline --ignore-scripts /runtime/realtime && \
    pnpm --filter @pixora/worker deploy --prod --legacy --offline --ignore-scripts /runtime/worker

FROM ${NODE_IMAGE} AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV APP_NAME=web-gateway
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --from=build /workspace/dist/apps/web/gateway ./dist/apps/web/gateway
COPY --from=build /workspace/dist/apps/web/site ./dist/apps/web/site
COPY --from=build /workspace/dist/apps/web/docs ./dist/apps/web/docs
COPY --from=build /workspace/dist/apps/web/lantern-harbor ./dist/apps/web/lantern-harbor
COPY --from=build /workspace/dist/apps/web/realtime ./dist/apps/web/realtime
COPY --from=build /workspace/dist/apps/worker ./dist/apps/worker
COPY --from=production-deps /runtime/gateway/node_modules ./dist/apps/web/gateway/node_modules
COPY --from=production-deps /runtime/realtime/node_modules ./dist/apps/web/realtime/node_modules
COPY --from=production-deps /runtime/worker/node_modules ./dist/apps/worker/node_modules

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "if (process.env.APP_NAME === 'worker') process.exit(0); fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((response) => { if (!response.ok) process.exit(1); }).catch(() => process.exit(1));"]
CMD ["node", "dist/apps/web/gateway/main.js"]
