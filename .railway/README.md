# Pixora on Railway

Michael manages the Railway deployment. The [project configuration](railway.ts) defines `web-gateway`, `web-realtime`, and `worker` from the root Dockerfile on `main`, plus a private Redis service with a data volume. Railway maps `pixora.visomi.dev` to the gateway on port 3000. Both HTTP services expose `/healthz`. The gateway forwards Socket.IO to realtime over private DNS, and Redis supplies `REDIS_URL` to realtime and worker.

Stack serves realtime inside its gateway. Pixora runs `web-realtime` as a separate service while the decision on whether to combine them is pending.

## Deploying configuration changes

The Railway TypeScript SDK is a workspace dev dependency. From the repository root, run `pnpm install --frozen-lockfile` and `pnpm nx run web-gateway:deployment-check` to validate the configuration locally.

1. In a checkout linked to the intended Railway project and environment, run `railway config plan --json` and review the proposed changes.
2. Once the changes are approved, run `railway config apply` and confirm the changes shown by the CLI.

The `pixora.visomi.dev` custom domain requires the DNS records Railway provides to be configured in Cloudflare.
