#!/usr/bin/env bash
set -euo pipefail

engine=${CONTAINER_ENGINE:-docker}
project=pixora-ci-$$
export CONTAINER_CHECK_GATEWAY_IMAGE="$project-web-gateway"
export CONTAINER_CHECK_WORKER_IMAGE="$project-worker"

compose() {
  "$engine" compose -f compose.yaml -f tools/deployment/compose.container-check.yaml -p "$project" "$@"
}

trap 'compose down --volumes || exit 1' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose build gateway worker

for image in "$CONTAINER_CHECK_GATEWAY_IMAGE" "$CONTAINER_CHECK_WORKER_IMAGE"; do
  test "$("$engine" image inspect --format '{{.Config.User}}' "$image")" = node
  "$engine" image inspect --format "$image {{.Size}} bytes" "$image"
done

start_gateway() {
  compose up --detach --no-build gateway
  local binding
  binding=$(compose port gateway 8080)
  endpoint=http://127.0.0.1:${binding##*:}
  curl --fail --silent --show-error --max-time 2 --retry 30 --retry-delay 1 --retry-all-errors \
    "$endpoint/healthz" >/dev/null
}

stop_gateway() {
  local container
  container=$(compose ps --quiet gateway)
  compose stop --timeout 12 gateway
  test "$("$engine" inspect --format '{{.State.ExitCode}}' "$container")" = 0
  echo "Gateway stopped with exit code 0"
}

check_realtime() {
  local status
  status=$(curl --fail --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}' \
    "$endpoint/socket.io/?EIO=4&transport=polling")
  test "$status" = 200
  echo "Socket.IO polling returned 200 ($1)"

  node --input-type=module - "$endpoint" <<'JS'
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';

const client = io(process.argv[2], { transports: ['websocket'], reconnection: false, timeout: 5000 });
const roomId = 'container-check';
let timeout;

try {
  const snapshot = await new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('Socket.IO snapshot timed out')), 5000);
    client.once('connect_error', reject);
    client.once('connect', () => client.emit('join', { version: 1, roomId }));
    client.once('snapshot', resolve);
  });

  assert.equal(client.io.engine.transport.name, 'websocket');
  assert.equal(snapshot.roomId, roomId);
  assert.ok(snapshot.players.some(({ id }) => id === client.id));
  console.log('Socket.IO joined a room and received its snapshot over WebSocket');
} finally {
  clearTimeout(timeout);
  client.disconnect();
}
JS
}

unset REALTIME_REDIS_URL
start_gateway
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
'

compose exec -T -w /app/dist/apps/web/realtime gateway node --input-type=module -e '
  import assert from "node:assert/strict";
  import { redisUrlSchema } from "@pixora/shared-protocol";

  for (const dependency of ["socket.io", "bullmq", "ioredis"]) {
    const entry = import.meta.resolve(dependency);
    assert.ok(entry.startsWith("file:///app/node_modules/"), entry);
    console.log(dependency, "resolves under /app/node_modules");
  }
  const protocol = import.meta.resolve("@pixora/shared-protocol");
  assert.equal(protocol, "file:///app/libs/shared/protocol/dist/index.js");
  assert.equal(redisUrlSchema.safeParse("redis://localhost").success, true);
  console.log("@pixora/shared-protocol resolves to", protocol);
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
compose run --rm --no-deps -T worker sh -ec '
  test "$(cat app-entrypoint)" = dist/apps/jobs/worker/main.js
  test -f dist/apps/jobs/worker/main.js
'
compose run --rm --no-deps -T worker sh -ec "$runtime_check"

worker_status=0
worker_output=$(compose run --rm --no-deps -T worker 2>&1) || worker_status=$?
printf '%s\n' "$worker_output"
test "$worker_status" = 1
[[ "$worker_output" == *'"msg":"REDIS_URL must be a redis:// or rediss:// URL"'* ]]
echo "Worker exited with code $worker_status for an empty REDIS_URL"

check_realtime memory
stop_gateway

compose up --detach --wait redis
export REALTIME_REDIS_URL=redis://redis:6379
start_gateway
check_realtime Redis
stop_gateway

queued=$(compose exec -T redis redis-cli LLEN bull:pixora-match-v1:wait)
test "$queued" = 1
echo "Redis received one match-summary job"
