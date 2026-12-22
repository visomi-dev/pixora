# Pixora on Railway

Michael manages the Railway deployment. The [Railway project configuration](railway.ts) follows Stack's topology with a gateway, a worker, and private Redis with a persistent volume. The gateway serves the site at `/`, docs at `/docs/`, Lantern Harbor at `/play/`, and in-process Socket.IO at `/socket.io/`. Railway maps `pixora.visomi.dev` to the gateway on port 8080 and checks `/healthz`.

The gateway and worker images are built from the root Dockerfile with `APP_NAME=web-gateway` and `APP_NAME=worker`. The worker image builds `jobs-worker`, and Railway starts it with `node dist/apps/jobs/worker/main.js`. Redis supplies the gateway's `REALTIME_REDIS_URL` and the worker's `REDIS_URL`.

Private Jaeger receives gateway and worker traces over OTLP HTTP/protobuf and stores them for 48 hours on the `jaeger-data` volume. Before applying the configuration, Michael must provision the `jaeger` service and set two matching secret variables on it. `JAEGER_HTPASSWD` contains a bcrypt htpasswd entry for the ingest account. `OTLP_AUTH_HEADER` contains `authorization=Basic%20<base64-user-colon-password>` for that account. The configuration preserves both secrets and references the header from the gateway and worker.

## Deploying configuration changes

The Railway TypeScript SDK is a workspace dev dependency. From the repository root, run `pnpm install --frozen-lockfile` and `pnpm nx run web-gateway:deployment-check` to validate the configuration locally.

1. In a checkout linked to the intended Railway project and environment, run `railway config plan --json` and review the proposed changes.
2. Once the changes are approved, run `railway config apply` and confirm the changes shown by the CLI.

## Setting up a fresh project

Railway's IaC workflow requires the custom domain to be registered separately before it can reconcile the domain declaration.

1. Temporarily omit the gateway's `domains` entry from `.railway/railway.ts`, then plan and apply the IaC.
2. Register the domain with `railway domain pixora.visomi.dev --service web-gateway --port 8080`.
3. Add both DNS records Railway provides to Cloudflare. The CNAME routes traffic and the TXT verifies ownership. See [Railway's custom domain setup](https://docs.railway.com/cli/domain#custom-domain-setup).
4. Restore the gateway's `domains` entry and run `railway config plan`. The plan should show no changes.
