# Pixora documentation

From the repository root, install dependencies with `pnpm install --frozen-lockfile`, then run:

```sh
pnpm nx build docs
pnpm nx serve docs
```

The build writes a static site to `dist/apps/docs`. Nx builds the shooter first. Open the preview at `/pixora/` on the local URL Astro prints. Set `DOCS_BASE_PATH` on both commands to use a different mount path. Use `DOCS_BASE_PATH=/` for a root deployment.

Edit Markdown in `guides/` and runnable TypeScript snippets in `samples/`. A guide embeds a snippet with an empty TypeScript fence with the info string `ts include=sample-name`. The typecheck target checks the samples against Pixora's public entry. TypeDoc regenerates `.generated/api` from the same entry, and the build emits both text indexes.

Run `pnpm nx run-many -t lint typecheck test build -p docs` to verify the site. The test target builds first and checks local links and anchors in the static output.
