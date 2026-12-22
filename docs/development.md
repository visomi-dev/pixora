# Local development

Install the workspace dependencies with `pnpm install --frozen-lockfile`. Node and pnpm versions are defined in `.node-version` and the root package's `devEngines`.

Run `pnpm dev` from the workspace root to start these servers.

| Project              | Default URL                   | Local mode                                     |
| -------------------- | ----------------------------- | ---------------------------------------------- |
| `web-gateway`        | <http://127.0.0.1:3000/>      | Built apps and Socket.IO, watched gateway      |
| `web-site`           | <http://127.0.0.1:4322/>      | Astro development                              |
| `web-docs`           | <http://127.0.0.1:4321/docs/> | Built docs and embedded game                   |
| `web-lantern-harbor` | <http://127.0.0.1:5173/play/> | Vite development                               |
| `worker`             | `REDIS_URL`                   | Built BullMQ consumer when Redis is configured |

Use `pnpm nx serve web-gateway` to preview the deployment routes on one port. The marketing site redirects `/` to `/en/` and offers Spanish at `/es/`. Rebuild the site, docs, or game to refresh its output in that preview and restart the gateway after rebuilding the site's server entry or realtime. Open [Shared world](http://127.0.0.1:3000/docs/shared-world/) in two windows to play through the gateway. Use `pnpm nx serve <project>` to run a single app. The standalone marketing site's links to docs and gameplay resolve through the gateway. For standalone Socket.IO development, run `pnpm nx serve web-realtime` on port 3001.

Use `pnpm ports` to list development, Redis, and gateway-based Playwright ports. Pass a name such as `pnpm ports gateway` to print one port. Set `DEV_PORT_BASE` to allocate a separate consecutive range in the order printed by `pnpm ports`. The VS Code browser launch configurations use the default ports.

Use Nx to run the same project checks as CI.

```sh
pnpm nx sync:check
pnpm nx run-many -t lint typecheck build test-ci
pnpm nx run-many -t e2e
```

The Playwright suites build their dependencies first. Docs and Lantern Harbor run standalone previews on loopback ports 14321 and 15173. Run `pnpm nx e2e web-site` for the localized site suite. It boots the compiled gateway on port 14322, and the gateway suite uses port 13000. They use `/usr/bin/chromium` locally. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use another Chromium binary.

## Production images

Run the container check with rootless Podman.

```sh
CONTAINER_ENGINE=podman pnpm nx run web-gateway:container-check
```

The root Dockerfile builds either `web-gateway` (the default) or `worker` through the `APP_NAME` build argument. The gateway includes realtime, listens on port 8080, and exposes `/healthz`.

The check uses a fresh Compose project and a dynamically allocated loopback port. It verifies the gateway routes, dependency resolution, and clean shutdown. It exercises Socket.IO polling and a WebSocket room join with and without Redis and checks that Redis receives a match-summary job. The worker must exit with a configuration error when `REDIS_URL` is empty. The check removes the Compose resources on exit and leaves the built images tagged for inspection.

## Redis

For the optional queue and Pub/Sub, start only Redis with rootless Podman Compose. Set `DEV_PORT_BASE` to an unused range for each checkout that runs concurrently. Use a unique Compose project name per checkout so each gets a separate network and volume.

```sh
export REDIS_HOST_PORT="$(pnpm --silent ports redis)"
podman compose -p pixora-my-checkout-dev -f compose.yaml -f compose.dev.yaml up -d --wait
export REALTIME_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}"
export REDIS_URL="$REALTIME_REDIS_URL"
pnpm dev
```

The gateway reads `REALTIME_REDIS_URL`. The worker and standalone realtime entry read `REDIS_URL`. Stop the development stack with `podman compose -p pixora-my-checkout-dev -f compose.yaml -f compose.dev.yaml down`. The pinned Redis image is `docker.io/library/redis:7-alpine` and must be available locally. For integration tests, use a separate project and port. The subshell below tears down the test stack and its volume even if a test fails.

```sh
(
  export REDIS_TEST_HOST_PORT="$(pnpm --silent ports redis-test)"
  compose_test() {
    podman compose -p pixora-my-checkout-test -f compose.yaml -f compose.test.yaml "$@"
  }
  trap 'compose_test down -v' EXIT
  compose_test up -d --wait &&
    REDIS_URL="redis://127.0.0.1:${REDIS_TEST_HOST_PORT}" \
      pnpm nx run-many -t test-redis -p web-realtime worker --skip-nx-cache
)
```

## Tracing with Jaeger

Start Jaeger with rootless Podman Compose and a checkout-specific project name. Compose allocates loopback ports automatically. Set `JAEGER_OTLP_HOST_PORT` or `JAEGER_QUERY_HOST_PORT` to choose unused ports explicitly.

```sh
podman compose -p pixora-my-checkout-dev up -d jaeger
export OTEL_EXPORTER_OTLP_ENDPOINT="http://$(podman compose -p pixora-my-checkout-dev --profile observability port jaeger 4318)"
podman compose -p pixora-my-checkout-dev --profile observability port jaeger 16686
pnpm dev
```

Open the reported query address in a browser. Visit `/healthz` or join a Socket.IO room to see `web-gateway` traces. With Redis configured, leave the last occupied seat in a room to enqueue a match summary and see a `worker` trace. The local Jaeger instance accepts unauthenticated OTLP on loopback and keeps traces on the Compose project's volume. Stop it with `podman compose -p pixora-my-checkout-dev --profile observability stop jaeger`.

Run `pnpm nx run web-gateway:jaeger-check` to verify that gateway and worker spans reach Jaeger. It builds both apps, starts isolated Jaeger and Redis services with loopback ports, joins and leaves a room, queries Jaeger, and removes its Compose project and volumes. Run this check locally for observability changes. The regular CI tasks cover tracing with in-memory spans.

## Linking workspace packages

Declare `"pixora": "workspace:*"` in the consuming project's `package.json` and import from `pixora` or `pixora/3d`. Declare `"@pixora/shared-protocol": "workspace:*"` in apps that use the shared realtime schemas. pnpm links the packages, and TypeScript, Vite, and Rolldown select the `@pixora/source` export condition. Use package exports for workspace imports and keep `tsconfig` path mappings out of the workspace.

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
pnpm nx g @nx/node:application apps/worker --name=worker \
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
