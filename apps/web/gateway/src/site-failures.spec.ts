import { execFile } from 'node:child_process';
import { Console } from 'node:console';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import pino from 'pino';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createGatewayApp } from './app';

const execute = promisify(execFile);
const server = createServer();
const workspace = fileURLToPath(new URL('../../../../', import.meta.url));
const docs = join(workspace, 'dist/apps/web/docs');
const play = join(workspace, 'dist/apps/web/lantern-harbor');
const secret = 'synthetic-private-query';
const query = `?token=${secret}`;
const stdout: string[] = [];
const stderr: string[] = [];
const logs: string[] = [];
let fixture: string;
let origin: string;
let addedRejectionListeners: number;

beforeAll(async () => {
  const fixtureRoot = join(workspace, 'apps/web/site/test-output');

  await mkdir(fixtureRoot, { recursive: true });

  const directory = await mkdtemp(join(fixtureRoot, 'failures-'));

  fixture = directory;
  const pages = join(directory, 'src/pages');

  await mkdir(pages, { recursive: true });

  await Promise.all([
    writeFile(
      join(fixture, 'astro.config.mjs'),
      `import node from '@astrojs/node';
export default {
  output: 'server',
  adapter: node({ mode: 'middleware' }),
  logger: { entrypoint: new URL('../../src/logger.js', import.meta.url) },
};`,
    ),
    writeFile(
      join(pages, 'render.astro'),
      `---
throw new Error('synthetic page exception');
---`,
    ),
    writeFile(
      join(pages, 'stream.js'),
      `let failStream;
export function GET({ url }) {
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('started'));
      if (url.searchParams.has('fail')) {
        failStream = () => controller.error(new Error('synthetic stream exception'));
      }
    },
    cancel() {
      throw new Error('synthetic cancellation exception');
    },
  }));
}
export function POST() {
  failStream();
  return new Response(null, { status: 204 });
}`,
    ),
  ]);

  await execute('pnpm', ['exec', 'astro', 'build', '--root', fixture], {
    cwd: workspace,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
    timeout: 30_000,
  });

  const listenersBefore = process.listenerCount('unhandledRejection');
  const app = await createGatewayApp({
    logger: pino({}, { write: (line) => logs.push(line) }),
    siteDirectory: join(fixture, 'dist'),
    docsDirectory: docs,
    playDirectory: play,
  });

  addedRejectionListeners = process.listenerCount('unhandledRejection') - listenersBefore;
  server.on('request', app).listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP listener');
  }

  origin = `http://127.0.0.1:${address.port}`;
}, 40_000);

afterAll(async () => {
  if (server.listening) {
    server.closeAllConnections();

    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  if (fixture) {
    await rm(fixture, { recursive: true, force: true });
  }
});

beforeEach(() => {
  stdout.length = 0;
  stderr.length = 0;
  logs.length = 0;
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdout.push(String(chunk));

    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderr.push(String(chunk));

    return true;
  });
  // Vitest otherwise relays console calls separately from the process streams.
  vi.stubGlobal('console', new Console(process.stdout, process.stderr));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();

  for (const output of [stdout, stderr, logs]) {
    expect(output.join('')).not.toMatch(
      /synthetic-private-query|\/(?:render|stream)\?|\/%ZZ|synthetic (?:page|stream|cancellation) exception|TypeError|\bat (?:file:|.+:\d+:\d+)/,
    );
  }
});

describe('Astro failure privacy through the gateway', () => {
  it('loads the site without adding an unhandled rejection listener', () => {
    expect(addedRejectionListeners).toBe(0);
  });

  it('responds with the gateway’s generic 500 when a page throws before streaming', async () => {
    const response = await fetch(`${origin}/render${query}`);

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.text();

    expect(body).toBe('The page could not be served.');
    expect(stderr.join('')).toContain('site.render_failed');
    expect(logs.join('')).toContain('site_request_failed');
  });

  it('returns a generic response for malformed percent encoding', async () => {
    const response = await fetch(`${origin}/%ZZ${query}`);

    expect(response.status).toBe(400);
    const body = await response.text();

    expect(body).toBe('');
  });

  it('delegates a Node Request conversion error to the gateway', async () => {
    const response = await new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const outgoing = request(`${origin}/render${query}`, { method: 'TRACE' }, (incoming) => {
        incoming.setEncoding('utf8');
        let body = '';

        incoming.on('data', (chunk: string) => {
          body += chunk;
        });
        incoming.once('error', reject);
        incoming.once('end', () => resolve({ status: incoming.statusCode, body }));
      });

      outgoing.once('error', reject);
      outgoing.end();
    });

    expect(response).toEqual({ status: 500, body: 'The page could not be served.' });
  });

  it('closes a response when streaming fails after the first chunk', async () => {
    const response = await fetch(`${origin}/stream${query}&fail=1`);
    const reader = response.body!.getReader();

    expect(response.status).toBe(200);
    const first = await reader.read();

    expect(new TextDecoder().decode(first.value)).toBe('started');
    const release = await fetch(`${origin}/stream`, { method: 'POST' });

    expect(release.status).toBe(204);

    await expect(reader.read()).rejects.toThrow();

    expect(logs.join('')).toContain('site_request_failed');
    const health = await fetch(`${origin}/healthz`);

    expect(health.status).toBe(200);
  });

  it('handles a client abort even when cancelling the stream fails', async () => {
    const response = await fetch(`${origin}/stream${query}`);
    const reader = response.body!.getReader();

    const first = await reader.read();

    expect(new TextDecoder().decode(first.value)).toBe('started');

    await reader.cancel();

    await vi.waitFor(() => expect(stderr.join('')).toContain('site_response_cancel_failed'));

    expect(logs.join('')).not.toContain('site_request_failed');
    const health = await fetch(`${origin}/healthz`);

    expect(health.status).toBe(200);
  });
});
