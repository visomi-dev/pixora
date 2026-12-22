import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createGatewayApp } from './app';

const server = createServer();
let origin: string;

beforeAll(async () => {
  const output = new URL('../../../../dist/apps/web/', import.meta.url);
  const app = await createGatewayApp({
    logger: pino({ enabled: false }),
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
  if (!server.listening) {
    return;
  }

  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Pixora gateway', () => {
  it.each([
    ['/en/', 'Build web games with PixiJS'],
    ['/es/', 'Crea juegos web con PixiJS'],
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
