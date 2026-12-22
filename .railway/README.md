# Pixora on Railway

Michael manages the Railway deployment. The gateway and worker images are built from the root Dockerfile with their respective `APP_NAME` values. Railway maps `pixora.visomi.dev` to the gateway on port 8080 and checks `/healthz`. The gateway serves Socket.IO on the same listener. Private Redis supplies the gateway's `REALTIME_REDIS_URL` and the worker's `REDIS_URL`.

The [Railway project configuration](railway.ts) still describes the previous topology. The change to the Railway services is tracked in a separate PR.

Stack serves realtime inside its gateway. Pixora runs `web-realtime` as a separate service while the decision on whether to combine them is pending.

## Deploying configuration changes

The Railway TypeScript SDK is a workspace dev dependency. From the repository root, run `pnpm install --frozen-lockfile` and `pnpm nx run web-gateway:deployment-check` to validate the configuration locally.

1. In a checkout linked to the intended Railway project and environment, run `railway config plan --json` and review the proposed changes.
2. Once the changes are approved, run `railway config apply` and confirm the changes shown by the CLI.

The `pixora.visomi.dev` custom domain requires the DNS records Railway provides to be configured in Cloudflare.
