# Pixora gateway

Run `pnpm nx serve web-gateway` from the workspace root. Nx builds the static applications and the gateway before serving them together at `http://127.0.0.1:3000/`. Run `pnpm nx test web-gateway` to exercise the routes with the built assets.

| Route      | Content                                          |
| ---------- | ------------------------------------------------ |
| `/`        | Pixora marketing site                            |
| `/docs/`   | Documentation, demos, and the agent text indexes |
| `/play/`   | Lantern Harbor                                   |
| `/healthz` | JSON health response                             |

Run the built gateway directly with `node dist/apps/web/gateway/main.mjs`. It serves static builds from sibling directories by default.

| Variable        | Default                                     |
| --------------- | ------------------------------------------- |
| `PORT`          | `3000`                                      |
| `HOST`          | `127.0.0.1` locally, `0.0.0.0` in the image |
| `SITE_APP_PATH` | `dist/apps/web/site`                        |
| `DOCS_APP_PATH` | `dist/apps/web/docs`                        |
| `PLAY_APP_PATH` | `dist/apps/web/lantern-harbor`              |

Overrides can be absolute or relative to the working directory. Each static directory contains its own `index.html` and `404.html`. HTML revalidates, fingerprinted Astro and Vite assets are immutable, and the agent indexes use `text/plain`.

Michael deploys the gateway to Railway at [pixora.visomi.dev](https://pixora.visomi.dev/) using the [Railway configuration](../../../.railway/README.md).
