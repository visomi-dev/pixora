# Local development

Install the workspace dependencies with `pnpm install --frozen-lockfile`. Node and pnpm versions are defined in `.node-version` and the root package's `devEngines`.

Run `pnpm dev` from the workspace root to start the documentation preview at <http://127.0.0.1:4321/docs/> and the Lantern Harbor Vite server at <http://127.0.0.1:5173/>. The docs preview builds the site and embeds the Lantern Harbor production build. Run either app on its own with `pnpm nx serve web-docs` or `pnpm nx serve web-lantern-harbor`.

Use `pnpm ports` to list the ports or pass the app name to print one port. Set `DEV_PORT_BASE` to assign consecutive ports to docs and Lantern Harbor, in that order. The VS Code browser launch configurations use the default ports.

Use Nx to run the same project checks as CI.

```sh
pnpm nx sync:check
pnpm nx run-many -t lint typecheck build test-ci
pnpm nx run-many -t e2e
```

The Playwright projects build the apps and preview them on loopback ports 14321 (docs) and 15173 (Lantern Harbor). They use `/usr/bin/chromium` locally. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use another Chromium binary.

## Linking workspace packages

Declare `"pixora": "workspace:*"` in the consuming project's `package.json` and import from `pixora` or `pixora/3d`. pnpm links the package, and TypeScript and Vite select its `@pixora/source` export condition. Use package exports for workspace imports and keep `tsconfig` path mappings out of the workspace.

After adding a project or changing its workspace dependencies, run `pnpm install` and `pnpm nx sync`. Include the updated lockfile and TypeScript project references in the change. CI runs `pnpm nx sync:check` to detect stale references. Nx's `typecheck` follows each project's references, including the Vitest and Playwright test configurations. The docs target also runs `astro check` for `.astro` files.

## Project generators

Pixora used these Nx 24.1.1 commands to scaffold the existing projects. The alignment run skipped post-generation installation callbacks and restored the existing sources, manifests, and package build settings.

```sh
pnpm nx g @nx/web:application apps/web/lantern-harbor --name=web-lantern-harbor \
  --bundler=vite --compiler=babel --unitTestRunner=vitest --linter=eslint \
  --e2eTestRunner=playwright --useProjectJson --tags=scope:web-frontend,type:app --no-interactive
pnpm nx g @nx/js:library libs/core --name=core --bundler=none --importPath=pixora \
  --unitTestRunner=vitest --linter=eslint --useProjectJson --skipPackageJson \
  --tags=scope:shared,type:lib --no-interactive
pnpm nx g @nx/playwright:configuration --project=web-docs-e2e --directory=src \
  --linter=eslint --skipInstall --skipPackageJson \
  --webServerCommand='pnpm exec astro preview --root apps/web/docs --port 14321' \
  --webServerAddress=http://127.0.0.1:14321/docs/ --no-interactive
```

The web generator creates `web-lantern-harbor-e2e` alongside the game. The Astro app uses explicit build and preview targets alongside the inferred TypeScript target. Its sibling project `web-docs-e2e` has a small `project.json` that the Playwright generator adds configuration to. Core uses the generated TypeScript project structure with tsdown wired into the build and release targets.
