# Pixora on Railway

Michael manages the Railway deployment. The gateway and worker images are built from the root Dockerfile with their respective `APP_NAME` values. Railway maps `pixora.visomi.dev` to the gateway on port 8080 and checks `/healthz`. The gateway serves Socket.IO on the same listener. Private Redis supplies the gateway's `REALTIME_REDIS_URL` and the worker's `REDIS_URL`.

The [Railway project configuration](railway.ts) still describes the previous topology. The change to the Railway services is tracked in a separate PR.

The authoring file uses `railway/iac` from the Railway TypeScript SDK. Run Railway IaC commands from an environment with that SDK available, such as the Stack authoring environment with `railway@3.16.0`. Pixora's application install and CI do not require the SDK.
