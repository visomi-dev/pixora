import type { APIRoute } from 'astro';

import { guides, sitePath } from '../navigation';

const apiSources = import.meta.glob<string>('../../.generated/api/**/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export const GET: APIRoute = ({ site }) => {
  const guideText = guides.map(({ title, slug, body }) => {
    const url = new URL(sitePath(`guides/${slug}/`), site);
    const content = (body ?? '').replaceAll(/\]\((\.\.\/[^)]+)\)/g, (_, href) => `](${new URL(href, url)})`);

    return `# ${title}\n\n${url}\n\n${content}`;
  });
  const reference = Object.entries(apiSources).map(([file, body]) => {
    const entry = file.slice('../../.generated/api/'.length);
    const url = new URL(sitePath(entry === 'index.md' ? 'api/' : `api/${entry.slice(0, -3)}/`), site);
    const title = entry === 'index.md' ? 'API reference' : entry.slice(0, -3).replace('/', ' · ');
    const content = body.replaceAll(/\]\((\/[^)\s]+)\)/g, (_, href) => `](${new URL(href, url)})`);

    return `# ${title}\n\n${url}\n\n${content.trim()}`;
  });

  return new Response(
    `${[
      '# Pixora documentation',
      'Pixora 1.0 is in beta. No breaking API changes are planned before 1.0. Install with `npm install pixora@next pixi.js@^8.24.0`.',
      'Import Pixora and PixiJS names from `pixora`. Install `pixi.js@^8.24.0` as a peer and keep subpath imports on `pixi.js`. [PixiJS API reference](https://pixijs.download/v8.24.0/docs/)',
      ...guideText,
      ...reference,
    ].join('\n\n---\n\n')}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
