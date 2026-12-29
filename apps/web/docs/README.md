# Pixora documentation

From the repository root, install dependencies with `pnpm install --frozen-lockfile`, then run:

```sh
pnpm nx build web-docs
pnpm nx serve web-docs
```

The build writes a static site to `dist/apps/web/docs`. Nx builds the relative-base Lantern Harbor bundle first so that it can run inside the docs. The gateway serves the docs at [pixora.visomi.dev/docs/](https://pixora.visomi.dev/docs/). Agent indexes are available at `/docs/llms.txt` and `/docs/llms-full.txt`. The local preview defaults to `/docs/` on the URL Astro prints. Set `DOCS_BASE_PATH` on both commands to use a different mount path, or set it to `/` to serve from the root.

The indexable documentation pages are listed in `/docs/sitemap.xml`.

Run `pnpm nx serve web-gateway` to preview the docs alongside the site and game. Open `/docs/beacon/` in either preview to run the Signal Beacon demo.

The [layout guide](guides/layout.md) demonstrates anchors, stacks, and reactive UI objects.

Edit user guides in `guides/`, contributor instructions in `contributing.md`, and TypeScript snippets in `samples/`. A guide embeds a snippet with an empty TypeScript fence with the info string `ts include=sample-name`. For a sample in a subfolder, use its relative path without the extension, such as `ts include=style-guide/main`. The typecheck target checks the samples against Pixora's public entry. TypeDoc regenerates `.generated/api` from the same entry, and the build emits both text indexes.

Run `pnpm nx run-many -t lint typecheck test build -p web-docs` to verify the site. The test target builds first and checks local links and anchors in the static output.

Run `pnpm nx e2e web-docs-e2e` to smoke-test the home page, an installation guide, the API reference, and `llms.txt` in Chromium. See the [Playwright generator command](../../../docs/development.md#project-generators).

See [Contributing](contributing.md#shared-world) for the Shared world demo source and local setup.

Use an empty fence with `ts include=sample-name forms` for paired examples. It reads `sample-name-functional.ts` and `sample-name.ts`, and both files must contain code. The page shares the selected form across samples. The full text index includes both forms under their labels.

Append `demo` to either fence to show a live result after the code, for example `ts include=layout forms demo`. Register the sample in `src/examples/` so its static example page imports the same file. The result follows the selected form and loads as it approaches the viewport. Text indexes still contain the code. The pilot sprite adapts the original Lantern Harbor ship in `apps/web/lantern-harbor/src/app/patrol/flight-art.ts`.

The API site renders TypeDoc's JSON model. Update `tools/api-areas.mjs` when the Pixora entries change. The build checks that each documented export belongs to an area. PixiJS's upstream exports link to the PixiJS reference. TypeDoc's Markdown output continues to feed the full text index.

`tools/public-routes.json` records the previous docs build's public HTML routes and anchors. The link check protects those URLs along with links in the current site. Search results are built into `search-index.json` from the rendered guide headings and the API page data.
