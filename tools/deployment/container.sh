#!/usr/bin/env bash
set -euo pipefail

engine=${CONTAINER_ENGINE:-docker}
project=pixora-ci-$$
export CONTAINER_CHECK_GATEWAY_IMAGE="$project-web-gateway"
export CONTAINER_CHECK_REALTIME_IMAGE="$project-web-realtime"
export CONTAINER_CHECK_WORKER_IMAGE="$project-worker"

compose() {
  "$engine" compose -f tools/deployment/compose.container-check.yaml -p "$project" "$@"
}

trap 'compose down --volumes || exit 1' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

build_options=(--target runtime)
if [[ ${engine##*/} == podman ]]; then
  # Podman drops Dockerfile health checks when building an OCI image.
  build_options+=(--format docker)
fi

"$engine" build "${build_options[@]}" --tag "$CONTAINER_CHECK_GATEWAY_IMAGE" .
"$engine" build "${build_options[@]}" --build-arg APP_NAME=web-realtime --tag "$CONTAINER_CHECK_REALTIME_IMAGE" .
"$engine" build "${build_options[@]}" --build-arg APP_NAME=worker --tag "$CONTAINER_CHECK_WORKER_IMAGE" .

for image in "$CONTAINER_CHECK_GATEWAY_IMAGE" "$CONTAINER_CHECK_REALTIME_IMAGE" "$CONTAINER_CHECK_WORKER_IMAGE"; do
  test "$("$engine" image inspect --format '{{.Config.User}}' "$image")" = node
  "$engine" image inspect --format "$image {{.Size}} bytes" "$image"
done

compose up --detach gateway realtime
binding=$(compose port gateway 8080)
endpoint=http://127.0.0.1:${binding##*:}
curl --fail --silent --show-error --max-time 2 --retry 30 --retry-delay 1 --retry-all-errors \
  "$endpoint/healthz" >/dev/null
root_response=$(curl --fail --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code} %{redirect_url}' "$endpoint/")
test "$root_response" = "302 $endpoint/en/"
echo "Gateway / returned 302 to /en/"
for route in /en/ /es/ /docs/ /play/; do
  status=$(curl --fail --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}' "$endpoint$route")
  test "$status" = 200
  echo "Gateway $route returned $status"
done

compose exec -T gateway node --input-type=module -e '
  import assert from "node:assert/strict";
  import { createRequire } from "node:module";

  const siteRequire = createRequire(new URL("./dist/apps/web/site/server/entry.mjs", import.meta.url));
  for (const dependency of ["astro", "@astrojs/node"]) {
    const manifest = siteRequire.resolve(dependency + "/package.json");
    assert.ok(manifest.startsWith("/app/node_modules/"), manifest);
    console.log(dependency, "resolves under /app/node_modules");
  }

  const site = await fetch("http://127.0.0.1:8080/es/");
  const html = await site.text();
  const stylesheet = html.match(/href="(\/_astro\/[^"]+\.css)"/)?.[1];
  assert.ok(stylesheet, "Expected an external Astro stylesheet");
  const css = await fetch("http://127.0.0.1:8080" + stylesheet);
  assert.equal(css.status, 200);
  await css.text();
  console.log(stylesheet, css.status);

  for (const [origin, route] of [["http://realtime:8080", "/healthz"], ["http://127.0.0.1:8080", "/socket.io/?EIO=4&transport=polling"]]) {
    const response = await fetch(origin + route, { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200, origin + route);
    await response.text();
    console.log(origin + route, response.status);
  }
'

runtime_check='
  for tool in nx typescript vitest pnpm; do
    if command -v "$tool" >/dev/null || [ -e "/app/node_modules/$tool" ]; then
      echo "Build tooling in the runtime image: $tool" >&2
      exit 1
    fi
  done
  cd "$(dirname "$(cat app-entrypoint)")"
  exec node --input-type=module -e "
    import assert from \"node:assert/strict\";
    import { redisUrlSchema } from \"@pixora/shared-protocol\";
    const protocol = import.meta.resolve(\"@pixora/shared-protocol\");
    assert.equal(protocol, \"file:///app/libs/shared/protocol/dist/index.js\");
    assert.equal(redisUrlSchema.safeParse(\"redis://localhost\").success, true);
    console.log(process.env.APP_NAME, protocol);
  "
'

compose exec -T gateway sh -ec "$runtime_check"
compose exec -T realtime sh -ec "$runtime_check"
compose run --rm --no-deps -T worker sh -ec "$runtime_check"

worker_status=0
worker_output=$(compose run --rm --no-deps -T worker 2>&1) || worker_status=$?
printf '%s\n' "$worker_output"
test "$worker_status" = 1
[[ "$worker_output" == *'"msg":"REDIS_URL must be a redis:// or rediss:// URL"'* ]]
echo "Worker exited with code $worker_status for an empty REDIS_URL"

compose stop --timeout 12 gateway realtime
for service in gateway realtime; do
  container=$("$engine" ps --all --quiet \
    --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$service")
  test "$("$engine" inspect --format '{{.State.ExitCode}}' "$container")" = 0
  echo "$service stopped with exit code 0"
done
