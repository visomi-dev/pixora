import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readdirSync, watch } from 'node:fs';
import { createServer, request as forwardRequest } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { localRedis, workspace } from './compose.mjs';
import { createLoadingPage, loadingPrefix as prefix } from './loading-page.mjs';
import { resolvePorts, validPort } from './ports.mjs';

const loopback = '127.0.0.1';
const projectRoots = [
  'assets/brand',
  'apps/web/gateway',
  'apps/web/site',
  'apps/web/docs',
  'apps/web/lantern-harbor',
  'apps/web/realtime',
  'apps/jobs/worker',
  'libs/core',
  'libs/shared/observability',
  'libs/shared/protocol',
];
const rootInputs = new Set([
  '.node-version',
  '.postcssrc.json',
  'styles.base.css',
  'nx.json',
  'tsconfig.json',
  'tsconfig.base.json',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
]);
const ignored = new Set([
  'node_modules',
  'dist',
  '.nx',
  '.astro',
  '.generated',
  '.git',
  'coverage',
  'tmp',
  'out-tsc',
  'test',
  'tests',
  'e2e',
  'test-output',
]);
const client = `const revision = document.currentScript.dataset.revision;
const events = new EventSource('${prefix}/events');
events.onmessage = ({ data }) => {
  const state = JSON.parse(data);
  if (state.ready && revision !== state.revision) location.reload();
};`;

export function isSource(path) {
  return (
    path.split(/[\\/]/).every((part) => !ignored.has(part) && !/^\.env(?:\.|$)/.test(part)) &&
    !/\.(?:spec|test)\.[cm]?[jt]sx?$/.test(path) &&
    !path.endsWith('~')
  );
}

// Changes during a build schedule one more build, even when the current build fails.
export function buildQueue(build, onError, debounce = 150) {
  let timer;
  let running;
  let dirty = false;
  let closed = false;

  async function drain() {
    while (dirty && !closed) {
      dirty = false;

      try {
        await build();
      } catch (error) {
        onError(error);
      }
    }
  }

  return {
    request() {
      if (closed) {
        return;
      }

      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (running) {
          return;
        }

        running = drain();

        await running;

        running = undefined;
      }, debounce);
    },
    async close() {
      closed = true;
      clearTimeout(timer);

      await running;
    },
  };
}

export function injectClient(html, revision = '') {
  // Use the page's revision even if a rebuild finishes before EventSource connects.
  const script = `<script defer src="${prefix}/client.js" data-revision="${revision}"></script>`;

  return html.replace(/<\/head>/i, (end) => script + end);
}

function serveAsset(response, type, body) {
  response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
}

function proxyOptions(request, port) {
  return { hostname: loopback, port, method: request.method, path: request.url, headers: request.headers };
}

function relayResponse(request, response, upstream, revision) {
  const headers = { ...upstream.headers };
  const html = headers['content-type']?.startsWith('text/html');
  const partial = upstream.statusCode === 206 || upstream.statusCode === 304;
  const encoded = headers['content-encoding'] && headers['content-encoding'] !== 'identity';

  upstream.on('error', () => response.destroy());

  if (!html || partial || encoded || request.method === 'HEAD') {
    response.writeHead(upstream.statusCode, headers);
    upstream.pipe(response);

    return;
  }

  delete headers['content-length'];
  delete headers.etag;
  headers['cache-control'] = 'no-store';
  upstream.setEncoding('utf8');
  let body = '';

  upstream.on('data', (chunk) => {
    body += chunk;
  });
  upstream.on('end', () => response.writeHead(upstream.statusCode, headers).end(injectClient(body, revision)));
}

function proxyHttp(request, response, port, revision) {
  const options = proxyOptions(request, port);

  options.headers = { ...request.headers, 'accept-encoding': 'identity' };
  const forwarded = forwardRequest(options, (upstream) => relayResponse(request, response, upstream, revision));

  forwarded.on('error', () => {
    if (!response.headersSent) {
      response.writeHead(503);
    }

    response.end();
  });
  response.on('close', () => forwarded.destroy());
  request.pipe(forwarded);
}

function proxyUpgrade(request, socket, head, port) {
  const forwarded = forwardRequest(proxyOptions(request, port));

  socket.on('close', () => forwarded.destroy());
  socket.on('error', () => socket.destroy());
  forwarded.on('error', () => socket.destroy());
  forwarded.on('response', (response) => {
    response.resume();
    socket.end(
      `HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
  });
  forwarded.on('upgrade', (response, upstream, upstreamHead) => {
    const headers = Object.entries(response.headersDistinct)
      .flatMap(([name, values]) => values.map((value) => `${name}: ${value}\r\n`))
      .join('');

    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n`);
    upstream.write(head);
    socket.write(upstreamHead);
    upstream.on('error', () => socket.destroy());
    upstream.on('close', () => socket.destroy());
    socket.on('close', () => upstream.destroy());
    upstream.pipe(socket).pipe(upstream);
  });
  forwarded.end();
}

function launch(command, args, options) {
  const detached = process.platform !== 'win32';
  const child = spawn(command, args, { ...options, stdio: 'inherit', detached });
  const finished = new Promise((resolve) => {
    child.once('error', (error) => console.error(error.message));
    child.once('close', resolve);
  });

  function signal(name) {
    try {
      if (detached) {
        process.kill(-child.pid, name);
      } else {
        child.kill(name);
      }
    } catch (error) {
      if (error.code !== 'ESRCH') {
        throw error;
      }
    }
  }

  return {
    finished,
    get exited() {
      return !child.pid || child.exitCode !== null || child.signalCode !== null;
    },
    async stop() {
      if (this.exited) {
        return;
      }

      signal('SIGTERM');
      const deadline = setTimeout(() => signal('SIGKILL'), 10_000);

      try {
        await finished;
      } finally {
        clearTimeout(deadline);
      }
    },
  };
}

async function upstreamPort() {
  const reservation = createServer();

  reservation.listen(0, loopback);

  await once(reservation, 'listening');

  const { port } = reservation.address();

  await new Promise((resolve) => reservation.close(resolve));

  return port;
}

async function waitForGateway(port, gateway, stop) {
  const url = `http://${loopback}:${port}/healthz`;
  const deadline = Date.now() + 30_000;

  while (!stop.aborted && !gateway.exited && Date.now() < deadline) {
    try {
      const probe = await fetch(url, { signal: AbortSignal.any([stop, AbortSignal.timeout(500)]) });

      await probe.body.cancel();

      if (probe.ok) {
        return;
      }
    } catch {
      // The gateway may still be loading the compiled apps.
    }

    await delay(100);
  }

  throw new Error('The development gateway did not become ready.');
}

function watchInputs(cwd, onChange, onError) {
  const watchers = new Map();

  function observe(path, recursive, onEvent) {
    const watcher = watch(path, { recursive }, onEvent);

    watcher.on('error', onError);
    watchers.set(path, watcher);
  }

  function observeProject(path) {
    const subtrees = new Set();

    function refreshSubtrees() {
      const next = new Set(
        readdirSync(path, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && isSource(entry.name))
          .map((entry) => join(path, entry.name)),
      );

      for (const subtree of subtrees) {
        if (!next.has(subtree)) {
          watchers.get(subtree).close();
          watchers.delete(subtree);
          subtrees.delete(subtree);
        }
      }

      for (const subtree of next) {
        if (!subtrees.has(subtree)) {
          observe(subtree, true, (_event, name) => {
            if (!name || isSource(name)) {
              onChange();
            }
          });
          subtrees.add(subtree);
        }
      }
    }

    observe(path, false, (event, name) => {
      if (name && !isSource(name)) {
        return;
      }

      if (event === 'rename') {
        refreshSubtrees();
      }

      onChange();
    });
    refreshSubtrees();
  }

  function close() {
    for (const watcher of watchers.values()) {
      watcher.close();
    }
  }

  try {
    observe(cwd, false, (_event, name) => {
      if (rootInputs.has(name)) {
        onChange();
      }
    });

    // Skip dependency and output directories before opening recursive watches.
    for (const project of projectRoots) {
      observeProject(join(cwd, project));
    }
  } catch (error) {
    close();

    throw error;
  }

  return close;
}

async function startDevelopment(env, cwd) {
  if (env.NODE_ENV === 'production') {
    throw new Error('Run the development launcher with NODE_ENV=development.');
  }

  const host = env.HOST || loopback;
  const port = validPort(env.PORT ?? resolvePorts(env).gateway);
  const redis = env.REDIS_URL ? undefined : localRedis(env, cwd);
  const redisUrl = env.REDIS_URL || redis.url;
  const runtime = {
    ...env,
    NODE_ENV: 'development',
    NX_DAEMON: 'false',
    NX_ISOLATE_PLUGINS: 'false',
    REDIS_URL: redisUrl,
    REALTIME_REDIS_URL: env.REALTIME_REDIS_URL ?? redisUrl,
  };
  const loading = await createLoadingPage();
  const stop = new AbortController();
  const clients = new Set();
  const upgrades = new Set();
  let revision = '';
  let ready = false;
  let upstream;
  let builder;
  let gateway;
  let worker;
  let closeWatchers;
  let redisAttempted = false;
  let redisReady = false;

  const state = () => `data: ${JSON.stringify({ ready, revision })}\n\n`;
  const publish = (event) => {
    for (const subscriber of clients) {
      subscriber.write(event);
    }
  };
  const server = createServer((request, response) => {
    const path = request.url?.split('?')[0];
    const brandFile = loading.brand.get(path);

    if (brandFile) {
      serveAsset(response, brandFile.type, brandFile.body);

      return;
    }

    switch (path) {
      case `${prefix}/events`:
        response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        clients.add(response);
        response.write(state());
        response.on('close', () => clients.delete(response));

        return;
      case `${prefix}/client.js`:
        serveAsset(response, 'text/javascript', client);

        return;
      case `${prefix}/loading.css`:
        serveAsset(response, 'text/css', loading.css);

        return;
    }

    if (ready) {
      proxyHttp(request, response, upstream, revision);

      return;
    }

    response.writeHead(503, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': '1',
      'content-security-policy':
        "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    });
    response.end(injectClient(loading.html));
  });

  server.on('upgrade', (request, socket, head) => {
    if (!ready || request.url?.split('?')[0] !== '/socket.io/') {
      socket.destroy();

      return;
    }

    upgrades.add(socket);
    socket.on('close', () => upgrades.delete(socket));
    proxyUpgrade(request, socket, head, upstream);
  });
  const heartbeat = setInterval(() => publish(': heartbeat\n\n'), 15_000);
  const spawnOptions = { cwd, env: runtime };
  const queue = buildQueue(rebuild, (error) => {
    if (!stop.signal.aborted) {
      console.error(`${error.message} Waiting for the next source change.`);
    }
  });

  async function rebuild() {
    ready = false;
    publish(state());

    await Promise.all([gateway?.stop(), worker?.stop()]);

    if (redis && !redisReady && !stop.signal.aborted) {
      redisAttempted = true;

      await redis.start();

      redisReady = true;
    }

    if (stop.signal.aborted) {
      return;
    }

    console.log('Development build started.');
    builder = launch(
      'pnpm',
      ['nx', 'run-many', '-t', 'build', '-p', 'web-gateway', 'jobs-worker', '--output-style=static'],
      spawnOptions,
    );

    const code = await builder.finished;

    if (code !== 0) {
      throw new Error('Development build failed.');
    }

    const assignedPort = await upstreamPort();

    if (stop.signal.aborted) {
      return;
    }

    upstream = assignedPort;
    gateway = launch(process.execPath, ['dist/apps/web/gateway/main.js'], {
      ...spawnOptions,
      env: { ...runtime, HOST: loopback, PORT: String(upstream) },
    });
    void gateway.finished.then(() => {
      ready = false;
      publish(state());
    });

    try {
      await waitForGateway(upstream, gateway, stop.signal);
    } catch (error) {
      await gateway.stop();

      throw error;
    }

    if (stop.signal.aborted || gateway.exited) {
      return;
    }

    worker = launch(process.execPath, ['dist/apps/jobs/worker/main.js'], spawnOptions);
    ready = true;
    revision = randomUUID();
    publish(state());
    console.log('Development gateway ready.');
  }

  async function close() {
    if (stop.signal.aborted) {
      return;
    }

    stop.abort();
    clearInterval(heartbeat);
    closeWatchers?.();
    for (const response of clients) {
      response.end();
    }
    for (const socket of upgrades) {
      socket.destroy();
    }

    const closed = new Promise((resolve) => server.close(resolve));

    server.closeAllConnections();

    await Promise.all([builder?.stop(), gateway?.stop(), worker?.stop(), queue.close(), closed]);

    if (redisAttempted) {
      await redis.stop();
    }
  }

  const shutdown = () => {
    void close().catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  };

  try {
    server.listen(port, host);

    await once(server, 'listening');

    closeWatchers = watchInputs(cwd, queue.request, (error) => {
      console.error(`Development source watcher failed: ${error.message}`);
      process.exitCode = 1;
      shutdown();
    });
    // The invoking shell can close its terminal before cleanup has finished.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.on(signal, shutdown);
    }

    console.log(`Development server listening on http://${host}:${port}/`);
    queue.request();
  } catch (error) {
    await close();

    if (error.code === 'EADDRINUSE') {
      throw new Error(`Port ${host}:${port} is already in use. Set DEV_PORT_BASE to a free range.`, { cause: error });
    }

    throw error;
  }
}

if (import.meta.main) {
  try {
    await startDevelopment(process.env, workspace);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
