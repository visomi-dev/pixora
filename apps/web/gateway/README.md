# Pixora gateway

Run `pnpm nx serve web-gateway` from the workspace root. Nx builds the static applications and the gateway before serving them together at `http://127.0.0.1:3000/`. The local target watches the gateway source with tsx and serves the built apps. Rebuild a static app to preview its changes through the gateway. Run `pnpm nx test web-gateway` for HTTP tests and `pnpm nx e2e web-gateway-e2e` to check the compiled gateway in Chromium.

| Route      | Content                                          |
| ---------- | ------------------------------------------------ |
| `/`        | Pixora marketing site                            |
| `/docs/`   | Documentation, demos, and the agent text indexes |
| `/play/`   | Lantern Harbor                                   |
| `/healthz` | JSON health response                             |

Run the built gateway directly with `node dist/apps/web/gateway/main.js`. It serves static builds from sibling directories by default.

| Variable        | Default                                     |
| --------------- | ------------------------------------------- |
| `PORT`          | `3000`                                      |
| `HOST`          | `127.0.0.1` locally, `0.0.0.0` in the image |
| `SITE_APP_PATH` | `dist/apps/web/site`                        |
| `DOCS_APP_PATH` | `dist/apps/web/docs`                        |
| `PLAY_APP_PATH` | `dist/apps/web/lantern-harbor`              |

Overrides can be absolute or relative to the working directory. Each static directory contains its own `index.html` and `404.html`. HTML revalidates, fingerprinted Astro and Vite assets are immutable, and the agent indexes use `text/plain`.

Michael deploys the gateway to Railway at [pixora.visomi.dev](https://pixora.visomi.dev/) using the [Railway configuration](../../../.railway/README.md).

The gateway proxies `/socket.io/` polling and WebSocket upgrades to `REALTIME_ORIGIN`. Use `pnpm dev` to run the gateway and realtime together. The [Shared world demo](../docs/guides/server-backed-games.md) uses this same-origin route.
