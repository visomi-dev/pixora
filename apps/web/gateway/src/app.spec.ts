import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { createTracing } from '@pixora/shared-observability';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createGatewayApp } from './app';

const server = createServer();
const output = new URL('../../../../dist/apps/web/', import.meta.url);
const brand = new URL('../../../../assets/brand/', import.meta.url);
const exporter = new InMemorySpanExporter();
const tracing = createTracing('web-gateway', [new SimpleSpanProcessor({ exporter })]);
const lines: string[] = [];
let origin: string;

beforeAll(async () => {
  const app = await createGatewayApp({
    logger: pino({ mixin: tracing.logFields }, { write: (line) => lines.push(line) }),
    tracing,
    siteDirectory: fileURLToPath(new URL('site/', output)),
    docsDirectory: fileURLToPath(new URL('docs/', output)),
    playDirectory: fileURLToPath(new URL('lantern-harbor/', output)),
  });

  server.on('request', app).listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  if (typeof address !== 'object' || !address) {
    throw new Error('Expected a TCP listener');
  }

  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  if (server.listening) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  await tracing.shutdown();
});

async function expectBrandAsset(path: string): Promise<void> {
  const response = await fetch(origin + path);
  const body = await response.arrayBuffer();
  const name = basename(path).replace(/\.[\w-]{8}(?=\.\w+$)/, '');
  const source = await readFile(new URL(name, brand));

  expect(response.status, path).toBe(200);
  expect(response.headers.get('content-type'), path).toMatch(/^image\//);
  expect(source.equals(Buffer.from(body)), path).toBe(true);
}

describe('Pixora gateway', () => {
  it('exports a route-level span and correlates the request log', async () => {
    const marker = 'synthetic-private-value';
    const clientTraceId = 'f'.repeat(32);
    const response = await fetch(`${origin}/docs/${marker}?search=${marker}`, {
      headers: { cookie: marker, traceparent: `00-${clientTraceId}-${'f'.repeat(16)}-01` },
    });

    expect(response.status).toBe(404);

    const span = exporter.getFinishedSpans().at(-1)!;

    expect(span.name).toBe('GET /docs/{*path}');
    expect(span.attributes).toEqual({
      'http.route': '/docs/{*path}',
      'http.request.method': 'GET',
      'http.response.status_code': 404,
    });
    expect(span.spanContext().traceId).not.toBe(clientTraceId);
    expect(lines.at(-1)).toContain(span.spanContext().traceId);
    expect(lines.at(-1)).not.toContain(marker);
  });

  it.each(['site/client/', 'docs/', 'lantern-harbor/'])('omits source map comments from %s assets', async (area) => {
    const directory = fileURLToPath(new URL(area, output));
    const files = await readdir(directory, { recursive: true });
    const assets = files.filter((path) => /\.(?:m?js|css|html)$/.test(path));

    expect(assets.length).toBeGreaterThan(0);

    for (const path of assets) {
      const body = await readFile(join(directory, path), 'utf8');

      expect(body, path).not.toMatch(/(?:\/\/|\/\*)[#@]\s*sourceMappingURL\s*=/);
    }
  });

  it('keeps generated source maps private, including encoded requests', async () => {
    const directory = fileURLToPath(new URL('lantern-harbor/', output));
    const files = await readdir(join(directory, 'assets'));
    const map = files.find((file) => file.endsWith('.js.map'));

    assert.ok(map, 'Lantern Harbor emits a JavaScript source map');

    for (const path of [map, map.replace(/\.map$/, '%2emap'), map.replace(/\.map$/, '.MAP')]) {
      const response = await fetch(`${origin}/play/assets/${path}?fixture=1`);
      const body = await response.text();

      expect(response.status).toBe(404);
      expect(body).toBe('Not Found');
    }

    const response = await fetch(`${origin}/play/assets/${map.slice(0, -4)}`);

    expect(response.status).toBe(200);
  });

  it.each([
    ['/en/', 'Draw with PixiJS. Build the game with Pixora.'],
    ['/es/', 'Dibuja con PixiJS. Arma el juego con Pixora.'],
    ['/docs/', 'Pixora'],
    ['/play/', 'Loading harbor'],
  ])('serves %s as revalidatable HTML', async (route, heading) => {
    const result = await fetch(origin + route);
    const html = await result.text();

    expect(result.status).toBe(200);
    expect(result.headers.get('content-type')).toMatch(/^text\/html/);
    expect(result.headers.get('cache-control')).toBe('no-cache');
    expect(html).toContain(heading);
  });

  it.each(['/docs', '/play'])('redirects %s to its canonical path and retains the query', async (route) => {
    const result = await fetch(`${origin}${route}?from=example`, { redirect: 'manual' });

    expect(result.status).toBe(308);
    expect(result.headers.get('location')).toBe(`${route}/?from=example`);
  });

  it.each([
    ['/missing', 'Back to Pixora'],
    ['/en/missing/', 'Back to Pixora'],
    ['/es/missing/', 'Volver a Pixora'],
    ['/docs/missing', 'documentation home'],
    ['/play/missing', 'Return to Lantern Harbor'],
  ])('uses the area’s 404 for %s', async (route, page) => {
    const result = await fetch(origin + route);
    const html = await result.text();

    expect(result.status).toBe(404);
    expect(result.headers.get('content-type')).toMatch(/^text\/html/);
    expect(result.headers.get('cache-control')).toBe('no-cache');
    expect(html).toContain(page);
  });

  it.each(['/docs/llms.txt', '/docs/llms-full.txt'])('serves %s as plain text', async (route) => {
    const result = await fetch(origin + route);
    const body = await result.text();

    expect(result.status).toBe(200);
    expect(result.headers.get('content-type')).toMatch(/^text\/plain/);
    expect(result.headers.get('cache-control')).toBe('no-cache');
    expect(body).toContain('https://pixora.visomi.dev/docs/');
  });

  it('serves the sitemap index announced by robots.txt and all listed URLs', async () => {
    const production = 'https://pixora.visomi.dev';
    const robots = await fetch(`${origin}/robots.txt`, { redirect: 'manual' });
    const robotsText = await robots.text();
    const declaration = /^Sitemap: (\S+)$/m.exec(robotsText);

    expect(robots.status).toBe(200);
    expect(robots.headers.get('content-type')).toMatch(/^text\/plain\b/);
    assert.ok(declaration, 'robots.txt declares a sitemap');
    expect(declaration[1]).toBe(`${production}/sitemap.xml`);

    async function fetchLocal(href: string): Promise<Response> {
      const url = new URL(href);

      expect(url.origin, href).toBe(production);

      const response = await fetch(origin + url.pathname + url.search, { redirect: 'manual' });

      expect(response.status, href).toBe(200);

      return response;
    }

    async function readSitemap(href: string, root: 'sitemapindex' | 'urlset'): Promise<string[]> {
      const response = await fetchLocal(href);
      const xml = await response.text();

      expect(response.headers.get('content-type'), href).toMatch(/^application\/xml\b/);
      expect(xml, href).toContain(`<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`);

      return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url.replaceAll('&amp;', '&'));
    }

    const sitemaps = await readSitemap(declaration[1], 'sitemapindex');

    expect(sitemaps.sort()).toEqual([`${production}/docs/sitemap.xml`, `${production}/sitemap-pages.xml`]);

    const pages = new Set<string>();

    for (const sitemap of sitemaps) {
      const locations = await readSitemap(sitemap, 'urlset');

      expect(locations.length, sitemap).toBeGreaterThan(0);

      for (const page of locations) {
        const response = await fetchLocal(page);

        await response.arrayBuffer();

        pages.add(page);
      }
    }

    for (const path of ['/en/', '/es/', '/play/', '/docs/', '/docs/guides/installation/']) {
      expect(pages.has(production + path), path).toBe(true);
    }
  }, 30_000);

  it('serves uncached health and security headers', async () => {
    const result = await fetch(`${origin}/healthz`);
    const body: unknown = await result.json();
    const csp = result.headers.get('content-security-policy');

    expect(result.status).toBe(200);
    expect(body).toEqual({ status: 'ok' });
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(result.headers.get('x-content-type-options')).toBe('nosniff');
    expect(result.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(result.headers.get('x-powered-by')).toBeNull();
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("connect-src 'self' data:");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
  });

  it.each([
    ['/en/', /^\/_astro\/.*\.css$/],
    ['/docs/', /^\/docs\/_astro\/.*\.css$/],
    ['/play/', /^\/play\/assets\/.*\.js$/],
  ])('caches fingerprinted assets referenced by %s', async (route, assetName) => {
    const page = await fetch(origin + route);
    const html = await page.text();
    const paths = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(([, path]) => path);
    const asset = paths.find((path) => assetName.test(path) && !path.endsWith('/highlight.css'));

    expect(asset).toBeDefined();

    const result = await fetch(`${origin}${asset}`);

    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it.each([
    '/en/',
    '/es/',
    '/en/missing/',
    '/docs/',
    '/docs/missing',
    '/play/',
    '/play/motion-check.html',
    '/play/missing',
  ])('serves the brand icons linked by %s', async (route) => {
    const page = await fetch(origin + route);
    const html = await page.text();
    const icons = [...html.matchAll(/<link\s[^>]*?rel="(?:icon|apple-touch-icon)"[^>]*>/g)].map(
      ([link]) => /href="([^"]+)"/.exec(link)![1],
    );

    expect(icons).toHaveLength(4);

    for (const icon of icons) {
      await expectBrandAsset(icon);
    }
  });

  it.each(['/en/', '/docs/', '/play/'])('serves the web manifest linked by %s and its icons', async (route) => {
    const page = await fetch(origin + route);
    const html = await page.text();
    const path = /<link rel="manifest" href="([^"]+)"/.exec(html)?.[1];

    assert.ok(path, 'The page links a web manifest');

    const response = await fetch(origin + path);
    const body: unknown = await response.json();
    const manifest = body as { start_url: string; icons: { src: string }[] };

    expect(response.headers.get('content-type')).toMatch(/^application\/manifest\+json/);
    expect(new URL(manifest.start_url, response.url).pathname).toBe(route === '/en/' ? '/' : route);
    expect(manifest.icons).toHaveLength(3);

    for (const { src } of manifest.icons) {
      await expectBrandAsset(new URL(src, response.url).pathname);
    }
  });

  it('revalidates a public game font without a content hash', async () => {
    const result = await fetch(`${origin}/play/fonts/orbitron-latin-wght-normal.woff2`);

    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('no-cache');
  });

  it.each(['/en/', '/es/'])('serves external assets and checks links and images on %s', async (page) => {
    const result = await fetch(origin + page);
    const html = await result.text();
    const links = new Set([...html.matchAll(/\s(?:href|src)="(\/[^"]*)"/g)].map(([, path]) => path));

    expect(html).not.toMatch(/<script\b(?![^>]*\bsrc=)|<style\b|\sstyle=/i);

    for (const link of links) {
      const response = await fetch(origin + link, { redirect: 'manual', method: 'HEAD' });

      expect(response.status, `${page} links to ${link}`).toBe(200);
    }
  });
});
