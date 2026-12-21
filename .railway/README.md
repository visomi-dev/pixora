# Pixora on Railway

Michael manages the Railway deployment. The [project configuration](railway.ts) defines `web-gateway`, `web-realtime`, and `worker` from the root Dockerfile on `main`, plus a private Redis service with a data volume. Railway maps `pixora.visomi.dev` to the gateway on port 3000. Both HTTP services expose `/healthz`. The gateway forwards Socket.IO to realtime over private DNS, and Redis supplies `REDIS_URL` to realtime and worker.

The authoring file uses `railway/iac` from the Railway TypeScript SDK. Run Railway IaC commands from an environment with that SDK available, such as the Stack authoring environment with `railway@3.16.0`. Pixora's application install and CI do not require the SDK.
