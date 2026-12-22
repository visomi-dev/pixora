# Pixora on Railway

Michael manages the Railway deployment. The [project configuration](railway.ts) defines `web-gateway`, `web-realtime`, and `worker` from the root Dockerfile on `main`, plus a private Redis service with a data volume. Each app service supplies its name as the `APP_NAME` build argument through its Railway variables. The resulting image starts the selected app with its default command.

Railway maps `pixora.visomi.dev` to the gateway on port 8080. Both HTTP services expose `/healthz` on port 8080. The gateway forwards Socket.IO to realtime over private DNS, and Redis supplies `REDIS_URL` to realtime and worker.

The authoring file uses `railway/iac` from the Railway TypeScript SDK. Run Railway IaC commands from an environment with that SDK available, such as the Stack authoring environment with `railway@3.16.0`. Pixora's application install and CI do not require the SDK.
