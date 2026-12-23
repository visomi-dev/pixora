import type { APIRoute } from 'astro';

import { guides, sitePath } from '../navigation';

export const GET: APIRoute = ({ site }) => {
  const url = (path: string) => new URL(sitePath(path), site).href;
  const lines = guides.map(({ title, slug, description }) => `- [${title}](${url(`guides/${slug}/`)}): ${description}`);

  return new Response(
    [
      '# Pixora',
      '',
      '> A TypeScript library for browser games with PixiJS, signals, and game objects.',
      '',
      `Pixora 1.0 is in alpha. Its API can still change, and the alpha is not on npm yet. [Run it from the repository](${url('guides/installation/#set-up-the-repository')}).`,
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
