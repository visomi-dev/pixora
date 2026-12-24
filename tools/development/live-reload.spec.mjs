import assert from 'node:assert/strict';
import test from 'node:test';

import { composeOptions, workspace } from './compose.mjs';
import { buildQueue, injectClient, isSource } from './live-reload.mjs';
import { createLoadingPage } from './loading-page.mjs';
import { resolvePorts, validPort } from './ports.mjs';

test('coalesces changes during a build and recovers from a failed build', async () => {
  const first = Promise.withResolvers();
  const release = Promise.withResolvers();
  const failed = Promise.withResolvers();
  const recovered = Promise.withResolvers();
  const failure = new Error('synthetic build failure');
  let calls = 0;
  const queue = buildQueue(
    async () => {
      calls++;

      switch (calls) {
        case 1:
          first.resolve();

          await release.promise;

          return;
        case 2:
          throw failure;
        case 3:
          recovered.resolve();
      }
    },
    failed.resolve,
    0,
  );

  try {
    queue.request();

    await first.promise;

    queue.request();
    queue.request();
    assert.equal(calls, 1);

    release.resolve();
    const error = await failed.promise;

    assert.equal(error, failure);
    assert.equal(calls, 2);

    queue.request();

    await recovered.promise;

    assert.equal(calls, 3);
  } finally {
    release.resolve();

    await queue.close();
  }
});

test('closing the queue discards pending and subsequent requests', async () => {
  const queue = buildQueue(() => assert.fail('unexpected build'), assert.fail);

  queue.request();

  await queue.close();

  queue.request();
});

test('watches code and content while excluding outputs, dependencies, tests and environment files', () => {
  for (const path of ['src/main.ts', 'src/pages/index.astro', 'content/setup.md', 'package.json']) {
    assert.equal(isSource(path), true, path);
  }

  for (const path of [
    'node_modules/package/index.js',
    'dist/main.js',
    '.generated/guides/setup.md',
    '.astro/types.d.ts',
    'src\\config\\.env.local',
    'src/main.spec.ts',
    'src/mock.test.mjs',
    'src/index.astro~',
    'test/fixture.json',
  ]) {
    assert.equal(isSource(path), false, path);
  }
});

test('uses an external script and stylesheet and stamps the served HTML with its revision', async () => {
  const { html, brand } = await createLoadingPage();

  assert.match(html, /href="\/__dev\/live-reload\/loading\.css"/);
  assert.doesNotMatch(html, /<style|style=|<script/);

  const { body: loader } = brand.get('/__dev/live-reload/brand/loader.css');
  const linked = [...html.matchAll(/href="([^"]+\/brand\/[^"]+)"/g)].map(([, path]) => path);
  const masks = [...`${loader}`.matchAll(/url\('\.\/([^']+)'\)/g)].map(
    ([, name]) => `/__dev/live-reload/brand/${name}`,
  );

  assert.deepEqual([...linked, ...masks].sort(), [...brand.keys()].sort());
  assert.match(
    injectClient(html, 'synthetic'),
    /<script defer src="\/__dev\/live-reload\/client\.js" data-revision="synthetic"><\/script><\/head>/,
  );
  assert.equal(injectClient('{"ok":true}'), '{"ok":true}');
});

test('uses existing ports and isolates the Compose and host Redis projects', () => {
  const defaults = resolvePorts({});
  const env = { DEV_PORT_BASE: '31000' };
  const app = composeOptions({ env });
  const redis = composeOptions({ env, redisOnly: true });
  const other = composeOptions({ env, cwd: `${workspace}/other-checkout` });

  assert.equal(defaults.gateway, 3000);
  assert.equal(app.options.env.DEV_HOST_PORT, '31003');
  assert.equal(redis.options.env.REDIS_HOST_PORT, '31007');
  assert.equal(app.args[2], app.options.env.COMPOSE_PROJECT_NAME);
  assert.deepEqual(app.args.slice(3), ['-f', 'compose.yaml', '-f', 'compose.dev.yaml']);
  assert.notEqual(redis.args[2], app.args[2]);
  assert.notEqual(other.args[2], app.args[2]);
  assert.throws(() => validPort('65536'));
  assert.throws(() => resolvePorts({ DEV_PORT_BASE: '65535' }), /DEV_PORT_BASE/);
});
