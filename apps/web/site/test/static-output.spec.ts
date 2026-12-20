import { access, readFile } from 'node:fs/promises';

import { expect, it } from 'vitest';

const output = new URL('../../../../dist/apps/web/site/', import.meta.url);

it.each(['index.html', '404.html'])('emits %s with assets compatible with the gateway CSP', async (page) => {
  const html = await readFile(new URL(page, output), 'utf8');
  const assets = [...html.matchAll(/(?:href|src)="\/(_astro\/[^"]+)"/g)].map(([, path]) => path);

  expect(assets.some((path) => path.endsWith('.css'))).toBe(true);
  expect(html).not.toMatch(/<(?:script|style)\b|\sstyle=/i);

  await Promise.all(assets.map((path) => access(new URL(path, output))));
});
