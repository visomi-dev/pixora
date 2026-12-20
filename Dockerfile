ARG NODE_IMAGE=node:24.15.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d

FROM ${NODE_IMAGE} AS build

WORKDIR /workspace
ENV NX_DAEMON=false HUSKY=0

RUN corepack enable && corepack prepare pnpm@12.15.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY libs/core/package.json ./libs/core/
COPY apps/web/gateway/package.json ./apps/web/gateway/
COPY apps/web/lantern-harbor/package.json ./apps/web/lantern-harbor/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm nx build web-gateway \
    && pnpm --filter @pixora/web-gateway deploy --prod --legacy --offline --ignore-scripts /runtime

FROM ${NODE_IMAGE} AS runtime

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000

COPY --from=build /runtime/node_modules ./node_modules
COPY --from=build /workspace/dist/apps/web/gateway ./dist/apps/web/gateway
COPY --from=build /workspace/dist/apps/web/site ./dist/apps/web/site
COPY --from=build /workspace/dist/apps/web/docs ./dist/apps/web/docs
COPY --from=build /workspace/dist/apps/web/lantern-harbor ./dist/apps/web/lantern-harbor

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((response) => { if (!response.ok) process.exit(1); }).catch(() => process.exit(1));"]
CMD ["node", "dist/apps/web/gateway/main.mjs"]
