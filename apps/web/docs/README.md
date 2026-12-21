# Pixora documentation

From the repository root, install dependencies with `pnpm install --frozen-lockfile`, then run:

```sh
pnpm nx build web-docs
pnpm nx serve web-docs
```

The build writes a static site to `dist/apps/web/docs`. Nx builds the relative-base Lantern Harbor bundle first so that it can run inside the docs. The gateway serves the docs at [pixora.visomi.dev/docs/](https://pixora.visomi.dev/docs/). Agent indexes are available at `/docs/llms.txt` and `/docs/llms-full.txt`. The local preview defaults to `/docs/` on the URL Astro prints. Set `DOCS_BASE_PATH` on both commands to use a different mount path, or set it to `/` to serve from the root.

Run `pnpm nx serve web-gateway` to preview the docs alongside the site and game. Open `/docs/beacon/` in either preview to run the Signal Beacon demo.

The [layout guide](guides/layout.md) demonstrates anchors, stacks, and reactive UI objects.

Edit Markdown in `guides/` and runnable TypeScript snippets in `samples/`. A guide embeds a snippet with an empty TypeScript fence with the info string `ts include=sample-name`. The typecheck target checks the samples against Pixora's public entry. TypeDoc regenerates `.generated/api` from the same entry, and the build emits both text indexes.

Run `pnpm nx run-many -t lint typecheck test build -p web-docs` to verify the site. The test target builds first and checks local links and anchors in the static output.

Run `pnpm nx e2e web-docs-e2e` to smoke-test the home page, an installation guide, the API reference, and `llms.txt` in Chromium. See the [Playwright generator command](../../../docs/development.md#project-generators).

The [Server-backed games guide](guides/server-backed-games.md) includes a Pixora multiplayer sample. Run it through `pnpm dev` at `/docs/shared-world/` so the browser reaches realtime through the gateway.
