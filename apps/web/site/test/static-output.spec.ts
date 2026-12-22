import { readdir } from 'node:fs/promises';

import { expect, it } from 'vitest';

const output = new URL('../../../../dist/apps/web/site/', import.meta.url);

it('emits assets in the client directory and a middleware entry in the server directory', async () => {
  const assets = await readdir(new URL('client/_astro/', output));
  const entry: unknown = await import(new URL('server/entry.mjs', output).href);

  expect(assets.some((path) => path.endsWith('.css'))).toBe(true);
  expect(assets.some((path) => path.endsWith('.png'))).toBe(true);
  expect(entry).toHaveProperty('handler', expect.any(Function));
});
