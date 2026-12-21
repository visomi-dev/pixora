# Pixora on Railway

Michael manages the Railway deployment. The [project configuration](railway.ts) defines one `web-gateway` service built from the root Dockerfile on `main`. The runtime starts `node dist/apps/web/gateway/main.js` and serves the marketing site, docs, and game. Railway maps `pixora.visomi.dev` to port 3000 and checks `/healthz`.

The authoring file uses `railway/iac` from the Railway TypeScript SDK. Run Railway IaC commands from an environment with that SDK available, such as the Stack authoring environment with `railway@3.16.0`. Pixora's application install and CI do not require the SDK.
