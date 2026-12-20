# Pixora documentation

From the repository root, install dependencies with `pnpm install --frozen-lockfile`, then run:

```sh
pnpm nx build docs
pnpm nx serve docs
```

The build writes a static site to `dist/apps/docs`. Nx builds the shooter first. The local preview defaults to `/pixora/` on the URL Astro prints. Set `DOCS_BASE_PATH` on both commands to use a different mount path, or set it to `/` to serve from the root.

The site will be deployed on Railway when Michael chooses. The default base path may change once the Railway domain is known.

The [layout guide](guides/layout.md) demonstrates anchors, stacks, and reactive UI objects.

Edit Markdown in `guides/` and runnable TypeScript snippets in `samples/`. A guide embeds a snippet with an empty TypeScript fence with the info string `ts include=sample-name`. The typecheck target checks the samples against Pixora's public entry. TypeDoc regenerates `.generated/api` from the same entry, and the build emits both text indexes.

Run `pnpm nx run-many -t lint typecheck test build -p docs` to verify the site. The test target builds first and checks local links and anchors in the static output.
