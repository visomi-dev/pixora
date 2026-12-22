import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

import { io } from 'socket.io-client';

const project = `pixora-jaeger-${randomUUID()}`;
const children = [];
const controller = new AbortController();
const { signal } = controller;

function compose(...args) {
  return execFileSync(
    'podman',
    ['compose', '-p', project, '-f', 'compose.yaml', '-f', 'compose.test.yaml', '--profile', 'observability', ...args],
    {
      encoding: 'utf8',
      env: { ...process.env, REDIS_TEST_HOST_PORT: '0', JAEGER_OTLP_HOST_PORT: '', JAEGER_QUERY_HOST_PORT: '' },
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: 120_000,
    },
  ).trim();
}

function address(service, port) {
  const binding = compose('port', service, String(port));

  assert.match(binding, /^127\.0\.0\.1:[1-9]\d*$/);

  return binding;
}

function start(entry, env) {
  signal.throwIfAborted();

  const child = spawn(process.execPath, [entry], { env: { ...process.env, ...env }, stdio: 'inherit' });
  const exited = once(child, 'exit');

  children.push({ child, exited });
}

async function eventually(read, description) {
  for (let attempt = 0; attempt < 80; attempt++) {
    signal.throwIfAborted();

    for (const { child } of children) {
      assert.equal(child.exitCode ?? child.signalCode, null, 'Gateway or worker exited early');
    }

    const response = await read().catch(() => undefined);

    if (response) {
      return response;
    }

    await delay(250, undefined, { signal });
  }

  throw new Error(`Timed out waiting for ${description}`);
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]) });

  assert.equal(response.status, 200);

  return response;
}

async function joinAndLeave(origin) {
  const socket = io(origin, { transports: ['websocket'] });

  try {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(5000)]);

    await once(socket, 'connect', { signal: timeout });

    socket.emit('join', { version: 1, roomId: 'jaeger-fixture' });

    // A snapshot confirms the room was joined before disconnect queues the job.
    await once(socket, 'snapshot', { signal: timeout });
  } finally {
    socket.disconnect();
  }
}

async function findOperations(query, service, operations, startedAt) {
  const params = new URLSearchParams({
    'query.serviceName': service,
    'query.startTimeMin': startedAt,
    'query.startTimeMax': new Date().toISOString(),
    'query.searchDepth': '10',
    'query.rawTraces': 'true',
  });
  const response = await get(`${query}/api/v3/traces?${params}`);
  const body = await response.text();
  const spans = body
    .trim()
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => JSON.parse(line).result?.resourceSpans ?? [])
    .flatMap((resource) => resource.scopeSpans ?? [])
    .flatMap((scope) => scope.spans ?? []);
  const matches = operations.map((operation) => spans.find((span) => span.name === operation));

  return matches.every(Boolean) ? matches : undefined;
}

async function run() {
  compose('up', '--detach', '--wait', 'redis', 'jaeger');

  const redis = `redis://${address('redis', 6379)}`;
  const endpoint = `http://${address('jaeger', 4318)}`;
  const query = `http://${address('jaeger', 16686)}`;

  await eventually(() => get(`${query}/api/v3/services`), 'Jaeger readiness');

  const startedAt = new Date().toISOString();
  const listener = createServer().listen(0, '127.0.0.1');

  await once(listener, 'listening');

  const { port } = listener.address();

  await new Promise((resolve) => listener.close(resolve));

  const origin = `http://127.0.0.1:${port}`;
  const otel = {
    OTEL_EXPORTER_OTLP_ENDPOINT: endpoint,
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: '',
    OTEL_EXPORTER_OTLP_HEADERS: '',
    OTEL_EXPORTER_OTLP_TRACES_HEADERS: '',
  };

  start('dist/apps/web/gateway/main.js', { ...otel, REALTIME_REDIS_URL: redis, HOST: '127.0.0.1', PORT: String(port) });
  start('dist/apps/jobs/worker/main.js', { ...otel, REDIS_URL: redis });

  await eventually(() => get(`${origin}/healthz`), 'gateway readiness');

  await joinAndLeave(origin);

  for (const [service, operations] of [
    ['web-gateway', ['GET /healthz', 'socket.io connect', 'socket.io join']],
    ['worker', ['match-summary process']],
  ]) {
    const spans = await eventually(() => findOperations(query, service, operations, startedAt), service);

    for (const span of spans) {
      assert.match(span.traceId, /^[a-f\d]{32}$/i);
      console.log(service, span.name, span.traceId);
    }
  }
}

for (const event of ['SIGINT', 'SIGTERM']) {
  process.once(event, () => controller.abort());
}

try {
  await run();
} finally {
  try {
    for (const { child } of children) {
      child.kill('SIGTERM');
    }

    const exits = await Promise.all(children.map(({ exited }) => exited));

    assert.ok(
      exits.every(([code]) => code === 0),
      'Gateway and worker shut down cleanly',
    );
  } finally {
    compose('down', '--volumes');
    assert.equal(compose('ps', '--all', '--quiet'), '');
  }
}
