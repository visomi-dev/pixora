import type { APIRoute } from 'astro';

import { guides, sitePath } from '../navigation.js';

export const GET: APIRoute = ({ site }) => {
  const url = (path: string) => new URL(sitePath(path), site).href;
  const lines = guides.map(({ title, slug, description }) => `- [${title}](${url(`guides/${slug}/`)}): ${description}`);

  return new Response(
    [
      '# Pixora',
      '',
      '> A TypeScript library for browser games with PixiJS, signals, and game objects.',
      '',
      'These docs cover the unreleased rewrite. The npm release (0.7.0) uses the previous, incompatible API.',
      '',
      '## Guides',
      '',
      ...lines,
      '',
      '## Reference',
      '',
      `- [API reference](${url('api/')})`,
      `- [Full guide text and API reference](${url('llms-full.txt')})`,
      `- [Playable example](${url('game/')})`,
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
