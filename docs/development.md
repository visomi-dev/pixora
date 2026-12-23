# Local development

Follow [Contributing](../apps/web/docs/contributing.md#set-up-the-repository) to clone the repository and install its dependencies. Node and pnpm versions are defined in `.node-version` and the root package's `devEngines`.

Run `pnpm dev` from the workspace root and open <http://127.0.0.1:3000/>. The gateway redirects `/` to `/en/` and also serves `/es/`, `/docs/`, `/play/`, and Socket.IO at `/socket.io/`. See [Contributing](../apps/web/docs/contributing.md#run-the-examples) for the local examples.

The proxy shows a loading page while Nx builds the apps and the gateway starts. Edits to the gateway, site, docs, game, realtime, worker, shared libraries, and root build inputs trigger a rebuild and restart. Open pages refresh when `/healthz` reports that the new gateway is ready. Build errors appear in the terminal, and the next source edit retries the build. Press Ctrl+C to stop the proxy, child processes, and its Redis Compose project.

Use `pnpm nx serve <project>` to serve an individual app. The default ports are 4322 for the Astro site, 4321 for the docs, 5173 for Lantern Harbor, and 3001 for standalone Socket.IO. The bilingual marketing home renders a playable Pixora harbor and a signal-controlled lantern. Its docs and game links resolve through the gateway. `pnpm nx serve web-gateway` also uses port 3000 and serves the compiled apps. Rebuild changed dependencies and restart that preview to pick up their output.

Use `pnpm ports` to list development, Redis, and gateway-based Playwright ports. Pass a name such as `pnpm ports gateway` to print one port. Set `DEV_PORT_BASE` to allocate a separate consecutive range in the order printed by `pnpm ports`. The VS Code browser launch configurations use the default ports.

## Container development

Use rootless Podman Compose to run the gateway, worker, and Redis in an isolated project.

```sh
pnpm dev:compose up -d
pnpm dev:compose logs -f app
pnpm dev:compose down -v
```

The development container bind-mounts the checkout to watch source edits. Dependencies, build output, and Nx data use Compose volumes. The app and Redis publish on loopback using the `gateway` and `redis` ports from `pnpm ports`. Use a different `DEV_PORT_BASE` for another checkout or when running the host and container workflows together. Use the same value for all Compose commands for a given project. After dependency changes, run `pnpm dev:compose down -v` followed by `pnpm dev:compose up -d --build` to refresh the dependency volumes. The first command also removes the project's local Redis data.

## Workspace checks

Run the workspace checks from the repository root.

```sh
pnpm exec stack-check
pnpm nx sync:check
pnpm nx run-many -t lint typecheck build test-ci
pnpm nx run-many -t e2e
```

`stack.json` selects the Stack profiles and lists the repository's deployables and exceptions. The baseline in `stack-baseline.json` is empty and may only shrink. Each exception requires a reason and a link to an architecture decision record (ADR).

The Playwright suites build their dependencies first. Docs and Lantern Harbor run standalone previews on loopback ports 14321 and 15173. Run `pnpm nx e2e web-site` for the localized site suite. It boots the compiled gateway on port 14322, and the gateway suite uses port 13000. They use `/usr/bin/chromium` locally. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use another Chromium binary.

To include WebKit in local docs and Lantern Harbor runs, point `PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH` at your installed Playwright WebKit launcher. With the variable unset, local runs use Chromium only. For example, on viserver:

```sh
export PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH="$HOME/.cache/ms-playwright/webkit-2405/pw_run.sh"
pnpm nx run web-docs-e2e:e2e --workers=1 --trace off
pnpm nx run web-lantern-harbor-e2e:e2e --workers=1 --trace off
```

WebKit uses iPhone emulation. After deployment, open <https://pixora.visomi.dev/play/motion-check.html> directly in Safari on an iPhone and follow the on-page checklist for physical sensor testing.

In CI, the `verify` job selects affected projects with an `e2e` target. On manual `workflow_dispatch` runs, it selects every project with that target. A separate `e2e` matrix job runs `pnpm nx run <project>:e2e` for each selected project. The docs and Lantern Harbor jobs install WebKit with `pnpm exec playwright install --with-deps webkit` and always run both browsers. The `required` job accepts a skipped `e2e` job only when `verify` selected no suites.

## Production images

Run the container check with rootless Podman.

```sh
CONTAINER_ENGINE=podman pnpm nx run web-gateway:container-check
```

The root Dockerfile selects an image through `APP_NAME`. The default is `web-gateway`. With `APP_NAME=worker`, it builds the `jobs-worker` project and starts `dist/apps/jobs/worker/main.js`. The gateway includes realtime, listens on port 8080, and exposes `/healthz`.

The check uses a fresh Compose project and a dynamically allocated loopback port. It verifies the gateway routes, dependency resolution, and clean shutdown. It exercises Socket.IO polling and a WebSocket room join with and without Redis and checks that Redis receives a match-summary job. The worker must exit with a configuration error when `REDIS_URL` is empty. The check removes the Compose resources on exit and leaves the built images tagged for inspection.

## Redis

`pnpm dev` starts Redis through rootless `podman compose` in a project with its own network and volume. The pinned image is `docker.io/library/redis:7-alpine` and must be available locally. The launcher removes the project and its Redis data on exit. Set `REDIS_URL` before starting to reuse an existing Redis service. The gateway uses that same URL by default and accepts an explicit `REALTIME_REDIS_URL` override. The standalone realtime and worker targets read `REDIS_URL` directly.

For integration tests, use a separate project and port. The subshell below tears down the test stack and its volume even if a test fails.

```sh
(
  export REDIS_TEST_HOST_PORT="$(pnpm --silent ports redis-test)"
  compose_test() {
    podman compose -p pixora-my-checkout-test -f compose.yaml -f compose.test.yaml "$@"
  }
  trap 'compose_test down -v' EXIT
  compose_test up -d --wait &&
    REDIS_URL="redis://127.0.0.1:${REDIS_TEST_HOST_PORT}" \
      pnpm nx run-many -t test-redis -p web-realtime jobs-worker --skip-nx-cache
)
```

## Tracing with Jaeger

For host development, start Jaeger in a separate rootless Podman Compose project. Compose allocates loopback ports automatically. Set `JAEGER_OTLP_HOST_PORT` or `JAEGER_QUERY_HOST_PORT` to choose unused ports explicitly. The live-reload launcher passes the shell's OpenTelemetry environment to the gateway and worker.

```sh
jaeger_compose() {
  podman compose -p pixora-my-checkout-jaeger --profile observability "$@"
}
jaeger_compose up -d jaeger
jaeger_compose port jaeger 16686
OTEL_EXPORTER_OTLP_ENDPOINT="http://$(jaeger_compose port jaeger 4318)" pnpm dev
```

Open the reported query address in a browser. Visit `/healthz` or join a Socket.IO room to see `web-gateway` traces. When the last player leaves a room, the gateway enqueues a match summary and the worker records a span while processing it. After stopping `pnpm dev`, run `jaeger_compose stop jaeger`. Use `jaeger_compose down -v` to remove the Jaeger project and its stored traces.

Run `pnpm nx run web-gateway:jaeger-check` to verify that gateway and worker spans reach Jaeger. It builds both apps, starts isolated Jaeger and Redis services with loopback ports, joins and leaves a room, queries Jaeger, and removes its Compose project and volumes. Run this check locally for observability changes. The regular CI tasks cover tracing with in-memory spans.

## Linking workspace packages

Declare `"pixora": "workspace:*"` in the consuming project's `package.json` and import from `pixora`, `pixora/3d`, or `pixora/sound`. Declare `"@pixora/shared-protocol": "workspace:*"` in apps that use the shared realtime schemas. pnpm links the packages, and TypeScript, Vite, and Rolldown select the `@pixora/source` export condition. Use package exports for workspace imports and keep `tsconfig` path mappings out of the workspace.

After adding a project or changing its workspace dependencies, run `pnpm install` and `pnpm nx sync`. Include the updated lockfile and TypeScript project references in the change. CI runs `pnpm nx sync:check` to detect stale references. Nx's `typecheck` follows each project's references, including the Vitest and Playwright test configurations. The docs target also runs `astro check` for `.astro` files.

## Project generators

Pixora used Nx 24.1.1 to scaffold these projects. The scaffolds were adapted to the existing sources, manifests, and build settings.

```sh
pnpm nx g @nx/web:application apps/web/lantern-harbor --name=web-lantern-harbor \
  --bundler=vite --compiler=babel --unitTestRunner=vitest --linter=eslint \
  --e2eTestRunner=playwright --useProjectJson --tags=scope:web-frontend,type:app --no-interactive
pnpm nx g @nx/js:library libs/core --name=core --bundler=none --importPath=pixora \
  --unitTestRunner=vitest --linter=eslint --useProjectJson --skipPackageJson \
  --tags=scope:shared,type:lib --no-interactive
pnpm nx g @nx/node:application apps/web/gateway --name=web-gateway \
  --bundler=rolldown --framework=express --unitTestRunner=vitest --e2eTestRunner=none \
  --linter=eslint --tags=scope:web-backend,type:app --useProjectJson \
  --skipPackageJson --skipFormat --no-interactive
pnpm nx g @nx/js:library libs/shared/protocol --name=shared-protocol \
  --importPath=@pixora/shared-protocol --bundler=none --unitTestRunner=vitest --linter=eslint \
  --tags=scope:shared,type:util --useProjectJson --skipPackageJson --skipFormat --no-interactive
pnpm nx g @nx/node:application apps/web/realtime --name=web-realtime \
  --bundler=rolldown --unitTestRunner=vitest --linter=eslint --tags=scope:web-backend,type:app \
  --useProjectJson --skipPackageJson --skipFormat --no-interactive
pnpm nx g @nx/node:application apps/jobs/worker --name=jobs-worker \
  --bundler=rolldown --unitTestRunner=vitest --linter=eslint --tags=type:app \
  --useProjectJson --skipPackageJson --skipFormat --no-interactive
pnpm nx g @nx/playwright:configuration --project=web-gateway-e2e --directory=src \
  --linter=eslint --skipInstall --skipPackageJson --skipFormat --no-interactive
pnpm nx g @nx/playwright:configuration --project=web-site --directory=e2e \
  --linter=eslint --skipInstall --skipPackageJson --skipFormat --no-interactive
pnpm nx g @nx/playwright:configuration --project=web-docs-e2e --directory=src \
  --linter=eslint --skipInstall --skipPackageJson \
  --webServerCommand='pnpm exec astro preview --root apps/web/docs --port 14321' \
  --webServerAddress=http://127.0.0.1:14321/docs/ --no-interactive
```

The web generator creates `web-lantern-harbor-e2e` alongside the game. Both Astro apps use explicit build and serve targets alongside the inferred TypeScript target. The marketing site keeps its Playwright config and tests in the app project. The docs and gateway E2E suites use sibling projects. Core uses the generated TypeScript project structure with tsdown wired into the build and release targets.
