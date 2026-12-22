ARG NODE_IMAGE=node:24.15.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
ARG APP_NAME=web-gateway

FROM ${NODE_IMAGE} AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NX_DAEMON=false
ENV ASTRO_TELEMETRY_DISABLED=1

WORKDIR /workspace
COPY package.json ./
RUN corepack enable && corepack prepare "pnpm@$(node -p "require('./package.json').devEngines.packageManager.version")" --activate

FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY libs/core/package.json ./libs/core/
COPY libs/shared/protocol/package.json ./libs/shared/protocol/
COPY libs/shared/observability/package.json ./libs/shared/observability/
COPY apps/web/gateway/package.json ./apps/web/gateway/
COPY apps/web/docs/package.json ./apps/web/docs/
COPY apps/web/realtime/package.json ./apps/web/realtime/
COPY apps/jobs/worker/package.json ./apps/jobs/worker/
COPY apps/web/lantern-harbor/package.json ./apps/web/lantern-harbor/
COPY apps/web/site/package.json ./apps/web/site/
COPY apps/web/docs-e2e/package.json ./apps/web/docs-e2e/
COPY apps/web/gateway-e2e/package.json ./apps/web/gateway-e2e/
COPY apps/web/lantern-harbor-e2e/package.json ./apps/web/lantern-harbor-e2e/
COPY patches ./patches
RUN HUSKY=0 pnpm install --frozen-lockfile

FROM deps AS workspace

COPY . .

FROM workspace AS development

ENV NODE_ENV=development
CMD ["node", "tools/development/live-reload.mjs"]

FROM workspace AS build

ARG APP_NAME

RUN build_project="$APP_NAME" \
    && case "$APP_NAME" in \
      web-gateway) app_dir=apps/web/gateway ;; \
      worker) build_project=jobs-worker; app_dir=apps/jobs/worker ;; \
      *) echo "Unknown APP_NAME: $APP_NAME" >&2; exit 1 ;; \
    esac \
    && pnpm nx build "$build_project" \
    && printf '%s\n' "dist/$app_dir/main.js" > app-entrypoint \
    && ln -s "/app/$app_dir/node_modules" "dist/$app_dir/node_modules" \
    && if [ "$APP_NAME" = web-gateway ]; then \
      ln -s /app/apps/web/realtime/node_modules dist/apps/web/realtime/node_modules; \
      ln -s /app/apps/web/site/node_modules dist/apps/web/site/node_modules; \
    fi

FROM base AS production-deps

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/gateway/package.json ./apps/web/gateway/
COPY apps/web/site/package.json ./apps/web/site/
COPY libs/core/package.json ./libs/core/
COPY apps/web/realtime/package.json ./apps/web/realtime/
COPY apps/jobs/worker/package.json ./apps/jobs/worker/
COPY libs/shared/protocol/package.json ./libs/shared/protocol/
COPY libs/shared/observability/package.json ./libs/shared/observability/
COPY patches ./patches
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM ${NODE_IMAGE} AS runtime

ARG APP_NAME

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
ENV APP_NAME=${APP_NAME}

# Preserve the workspace layout used by pnpm's relative dependency links.
COPY --from=production-deps /app/ ./
COPY --from=build /workspace/libs/shared/protocol/dist ./libs/shared/protocol/dist
COPY --from=build /workspace/libs/shared/observability/dist ./libs/shared/observability/dist
COPY --from=build /workspace/dist/apps ./dist/apps
COPY --from=build /workspace/app-entrypoint ./app-entrypoint

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "if (process.env.APP_NAME === 'worker') process.exit(0); fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((response) => { if (response.status !== 200) process.exitCode = 1; }).catch(() => { process.exitCode = 1; });"]
CMD ["sh", "-c", "exec node \"$(cat app-entrypoint)\""]
