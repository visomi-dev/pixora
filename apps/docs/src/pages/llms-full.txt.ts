import type { APIRoute } from 'astro';

import { guides, sitePath } from '../navigation.js';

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
      'These docs cover the unreleased rewrite. The npm release (0.7.0) uses the previous, incompatible API.',
      ...guideText,
      ...reference,
    ].join('\n\n---\n\n')}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
